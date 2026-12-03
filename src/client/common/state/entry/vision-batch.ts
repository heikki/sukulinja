import { computed, signal } from '@lit-labs/signals';

import { ApiError } from '@/client/common/data/dataset-api';
import type { DatasetApi } from '@/client/common/data/dataset-api';
import type { Readable } from '@/client/common/state/store';
import type { ClaudeModel } from '@/shared/assistant-choices';
import { estimatesByImage, estimatesOn } from '@/shared/estimates';
import type {
  VisionSurvey,
  VisionTook,
  VisionTry,
  VolumeCitation,
  VolumeLocating
} from '@/shared/types';

interface ImageAt {
  volumeId: string;
  image: number;
}

export type Took = VisionTook;

// Vision Match of every estimate on an Image (ADR-0029). It asks one question
// for the Image, and one for each Image around it while some estimates are not
// found. Or it is Vision Match of every estimate in a Volume (ADR-0032): its
// page survey first, then each Image.
//
// The state has the time and the current step, then the try and cost of each
// estimate, or the refusal. For a Volume, it also has the reading of its
// survey. A survey can also run alone, as a test.
export type VisionBatch =
  | { searching: ClaudeModel; since: number; of: number; step: string | null }
  | {
      scope: 'image' | 'volume' | 'survey';
      tries: Array<{ row: VolumeCitation; tried: VisionTry }>;
      of: number;
      refused: string | null;
      took: Took | null;
      survey: Surveyed | null;
    };

export type Surveyed = Pick<VisionSurvey, 'pinned' | 'settled'> & {
  readBefore: boolean;
};

function surveyedOf({ pinned, settled, readings, cached }: VisionSurvey) {
  return { pinned, settled, readBefore: readings > 0 && cached === readings };
}

function tookOf({ model, readings, cached, dollars, seconds }: VisionSurvey) {
  return { model, readings, cached, dollars, seconds };
}

type BatchAsks = Pick<
  DatasetApi,
  'findAllOnImage' | 'surveyPages' | 'locateVolume' | 'discard'
>;

function triesOf(rows: VolumeCitation[], tries: VisionTry[]) {
  const byId = new Map(tries.map((t) => [t.links.citationId, t]));
  return rows.flatMap((row) => {
    const tried = byId.get(row.citation.id);
    return tried === undefined ? [] : [{ row, tried }];
  });
}

interface Scope {
  volumeId: string;
  image: number | null;
}

interface Shown {
  volume: Readable<{ id: string; label: string } | null>;
  image: Readable<number>;
  citations: Readable<VolumeCitation[] | null | 'failed'>;
}

// This object runs Vision Match in the Scan viewer (ADR-0029).
export interface VisionSearch {
  // It holds the estimates on the shown Image.
  estimates: Readable<VolumeCitation[]>;
  // It holds the estimates in the shown Volume by Image, one for each record.
  estimatesInVolume: Readable<Array<{ image: number; rows: VolumeCitation[] }>>;
  // It stays for its Image or Volume while that shows, until a forget.
  batch: Readable<VisionBatch | null>;
  // It searches for the estimates on the shown Image.
  findAll: (model: ClaudeModel) => Promise<void>;
  // It surveys the pages first, and then it searches for the estimates in the
  // shown Volume (ADR-0032).
  findAllInVolume: (model: ClaudeModel) => Promise<void>;
  // It only surveys the pages of the shown Volume. It makes no Match.
  surveyPages: (model: ClaudeModel) => Promise<void>;
  // It removes every Match of the kept search. After a survey, it removes
  // nothing.
  undo: () => Promise<void>;
  forget: () => void;
}

// Runs Vision Match over the estimates on the shown Image, or in its Volume,
// and gives its progress. `settled` gets a call at the end and after the survey
// of a Volume, so the citations reload. The state keeps the result for its
// Image or Volume while that shows, until `forget`.
export function visionBatching(
  { volume, image, citations }: Shown,
  { findAllOnImage, surveyPages, locateVolume, discard }: BatchAsks,
  settled: () => Promise<void>
): VisionSearch {
  const shown = computed(() => {
    const v = volume.get();
    return v === null ? null : { volumeId: v.id, image: image.get() };
  });
  const estimates = computed(() => {
    const rows = citations.get();
    return Array.isArray(rows) ? estimatesOn(rows, image.get()) : [];
  });
  const kept = signal<{ at: Scope; status: VisionBatch } | null>(null);
  const status = computed(() => {
    const k = kept.get();
    const here = shown.get();
    return k !== null &&
      here !== null &&
      k.at.volumeId === here.volumeId &&
      (k.at.image === null || k.at.image === here.image)
      ? k.status
      : null;
  });
  const inVolume = computed(() => {
    const rows = citations.get();
    return Array.isArray(rows) ? estimatesByImage(rows) : [];
  });

  // The refusal of a failed request, in the words of the app. Any other error
  // is a bug. The state throws it again after it releases the batch.
  function refusalOf(err: unknown) {
    if (err instanceof ApiError) return err.message;
    kept.set(null);
    throw err instanceof Error ? err : new Error(String(err));
  }

  function searching() {
    const k = kept.get();
    return k !== null && 'searching' in k.status;
  }

  async function run(model: ClaudeModel) {
    const at = shown.get();
    const rows = estimates.get();
    if (at === null || rows.length === 0 || searching()) return;
    const of = rows.length;
    const since = Date.now();
    kept.set({ at, status: { searching: model, since, of, step: null } });
    const ids = rows.map((r) => r.citation.id);
    const status = await findAllOnImage({ citationIds: ids, at, model })
      .then(({ tries, ...took }): VisionBatch => ({
        scope: 'image',
        tries: triesOf(rows, tries),
        of,
        refused: null,
        took,
        survey: null
      }))
      .catch((err: unknown): VisionBatch => ({
        scope: 'image',
        tries: [],
        of,
        refused: refusalOf(err),
        took: null,
        survey: null
      }));
    kept.set({ at, status });
    await settled();
  }

  // Locates every estimate in the shown Volume on the server (ADR-0032). The
  // page survey comes first when no page is known. Then the estimates of each
  // Image follow in turn. The citations reload after the survey and at the end,
  // so they show the tries.
  async function runVolume(model: ClaudeModel) {
    const v = volume.get();
    if (v === null || searching()) return;
    const at: Scope = { volumeId: v.id, image: null };
    const since = Date.now();
    function step(text: string, of: number) {
      kept.set({ at, status: { searching: model, since, of, step: text } });
    }
    let of = inVolume.get().flatMap((on) => on.rows).length;
    step('reading page numbers', of);
    let took: Took | null = null;
    let surveyed: Surveyed | null = null;
    const tried: VisionTry[] = [];
    let refused: string | null = null;
    async function told(line: VolumeLocating) {
      if ('surveyed' in line) {
        surveyed = surveyedOf(line.surveyed);
        await settled();
      } else if ('searching' in line) {
        const { nth, images, estimates } = line.searching;
        of = estimates;
        step(`Image ${nth} of ${images}`, of);
      } else if ('tried' in line) {
        tried.push(...line.tried);
      } else if ('done' in line) {
        took = line.done;
      } else if ('refused' in line) {
        ({ refused, took } = line);
      }
    }
    try {
      for await (const line of locateVolume({
        volumeId: v.id,
        volume: v.label,
        model
      })) {
        await told(line);
      }
    } catch (err) {
      refused = refusalOf(err);
    }
    await settled();
    const rows = citations.get();
    const tries = triesOf(Array.isArray(rows) ? rows : [], tried);
    kept.set({
      at,
      status: { scope: 'volume', tries, of, refused, took, survey: surveyed }
    });
  }

  // The page survey of the shown Volume alone, as a test (ADR-0032). It reads
  // again each time.
  async function runSurvey(model: ClaudeModel) {
    const v = volume.get();
    if (v === null || searching()) return;
    const at: Scope = { volumeId: v.id, image: null };
    const since = Date.now();
    const step = 'reading page numbers';
    kept.set({ at, status: { searching: model, since, of: 0, step } });
    const done = { scope: 'survey' as const, tries: [], of: 0 };
    const status = await surveyPages({
      volumeId: v.id,
      volume: v.label,
      model,
      fresh: true
    })
      .then((survey): VisionBatch => ({
        ...done,
        refused: null,
        took: tookOf(survey),
        survey: surveyedOf(survey)
      }))
      .catch((err: unknown): VisionBatch => ({
        ...done,
        refused: refusalOf(err),
        took: null,
        survey: null
      }));
    kept.set({ at, status });
    await settled();
  }

  async function undo() {
    const k = kept.get();
    if (k === null || 'searching' in k.status) return;
    const matches = k.status.tries.flatMap(({ tried }) => {
      const at = matchAt(tried);
      return at === null ? [] : [{ citationId: tried.links.citationId, at }];
    });
    kept.set(null);
    try {
      for (const { citationId, at } of matches) {
        // eslint-disable-next-line no-await-in-loop -- one Discard after another
        await discard({ citationId, at });
      }
    } finally {
      await settled();
    }
  }

  function forget() {
    if (!searching()) kept.set(null);
  }

  return {
    batch: status,
    estimates,
    estimatesInVolume: inVolume,
    findAll: run,
    findAllInVolume: runVolume,
    surveyPages: runSurvey,
    undo,
    forget
  };
}

export function matchAt(tried: VisionTry): ImageAt | null {
  if (tried.missed !== null || !('links' in tried.links)) return null;
  const match = tried.links.links.find((l) => l.certainty === 'match');
  return match === undefined || match.precision === 'volume'
    ? null
    : { volumeId: match.volumeId, image: match.image };
}

// Their Boxes show while the result shows.
export function foundKeys(batch: VisionBatch | null) {
  if (batch === null || 'searching' in batch) return new Set<string>();
  return new Set(
    batch.tries
      .filter((t) => t.tried.missed === null)
      .map((t) => t.row.citation.recordKey)
  );
}

export function missedOf(
  tries: Array<{ row: VolumeCitation; tried: VisionTry }>
) {
  return tries
    .flatMap(({ row, tried }) =>
      tried.missed === null ? [] : [{ row, why: tried.missed }]
    )
    .toSorted((a, b) => imageOf(a.row) - imageOf(b.row));
}

function imageOf(row: VolumeCitation) {
  return row.link.precision === 'volume' ? 0 : row.link.image;
}
