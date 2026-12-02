// Test support: a Dataset API that answers from values that the test gives. So
// the app state runs without a server. It keeps no copy of the rules of the
// app. A read answers from the given dataset. Unknown people, Volumes and
// Conversions get an ApiError in the words of the server. Any other call
// answers with the value that the test gave for its name, or with undefined.
// Tests of the rules of the app use the server of the app (served.ts).
//
// Two reads do more than a look-up. The page numbering of the app
// (common/page-numbering) counts the pages of a Volume from its pins, not a
// copy of it. A switch of the filming of a Volume puts the new Astia scan in
// its place, as Astia does.

import { bookKind } from '@/common/books';
import { OPERATIONS } from '@/common/operations';
import {
  numberingOf,
  pageNumbering,
  unnumbered
} from '@/common/page-numbering';
import type { NumberedPin } from '@/common/page-numbering';
import type {
  Applied,
  AssistantEvent,
  BookSuggestion,
  Change,
  ChurchBookArchive,
  CitationLinks,
  FamilyRow,
  ListedBook,
  PageMark,
  PersonDetails,
  PersonRow,
  PhotoRow,
  Reminder,
  StalePin,
  VisionPageTry,
  VisionSurvey,
  VolumeChoices,
  VolumeCitation,
  VolumeLocating,
  VolumePages
} from '@/common/types';

import { ApiError, NOT_RESPONDING } from './';
import type { DatasetApi } from './';

export interface MemoryVolume {
  images: number;
  citations: VolumeCitation[];
  // Its Page pins. The fake counts its pages from them as the app does.
  pins?: NumberedPin[];
  // Its page numbers marked as checked, or as none.
  mark?: PageMark;
  // The new Astia scan of it, until the switch. It has its Image count and the
  // pins that the switch leaves out.
  rescan?: { images: number; stale: StalePin[] };
  // The title of its archive.
  archive?: string;
}

export interface MemoryDataset {
  persons?: PersonRow[];
  families?: FamilyRow[];
  // By person id.
  details?: Record<number, PersonDetails>;
  // The references of each person by person id, in the order of their
  // resolution.
  links?: Record<number, CitationLinks[]>;
  // By Volume id.
  volumes?: Record<string, MemoryVolume>;
  // The answer of a Conversion save, by citation id.
  conversions?: Record<number, CitationLinks>;
  // The answer of a Discard, by citation id.
  discards?: Record<number, CitationLinks>;
  // The answer of a search for all estimates on an Image.
  visionPage?: VisionPageTry;
  // The answer of a page survey.
  survey?: VisionSurvey;
  // The lines of a locate of the estimates of a Volume.
  locating?: VolumeLocating[];
  // The Volumes that can hold each reference, by citation id.
  choices?: Record<number, VolumeChoices>;
  // Newest first.
  reminders?: Reminder[];
  // Newest first.
  changes?: Change[];
  // The places in the Facts.
  places?: string[];
  // The archives of the church books.
  archives?: ChurchBookArchive[];
  bookList?: ListedBook[];
  // The church books that should hold each person, by person id.
  books?: Record<number, BookSuggestion[]>;
  // By Photo id.
  photos?: Record<number, PhotoRow>;
  // The events of the assistant for each turn, in order.
  assistant?: AssistantEvent[][];
  // The result of each applied Proposal, in order.
  applied?: Applied[];
}

export interface MemoryOptions {
  // Every call fails, as when the app does not answer.
  down?: boolean;
  // The answer of a call, by its name. It wins over the given dataset. A test
  // can also set the answer of a call later, as `api.persons = …`.
  answers?: Partial<DatasetApi>;
}

// One call. It has the name of the call and its input. A call with no input has
// no input field.
export interface Call {
  name: string;
  input: unknown;
}

export type MemoryDatasetApi = DatasetApi & {
  // Every call, in order. The addresses of Images and Photos are not calls.
  calls: Call[];
  // The inputs of the calls with that name, in order.
  inputsOf: (name: keyof DatasetApi) => unknown[];
};

type Given = (...args: unknown[]) => unknown;

// The address of an Image, as the Astia viewer gives it.
function viewerUrl(volumeId: string, fileId: string) {
  return `memory:viewer/?fileId=${fileId}&aineistoId=${volumeId}`;
}

// The pages that the Page pins of the Volume put on its Images. `label` is its
// label. The page numbering of the app counts them.
function pagesOf(v: MemoryVolume, label: string): VolumePages {
  const pins = v.pins ?? [];
  const numbering = numberingOf(v.mark, pins.length > 0);
  const images =
    v.mark === 'none'
      ? unnumbered(v.images)
      : pageNumbering(pins, v.images, bookKind(label)).pages();
  return { images, numbering };
}

function found<T>(value: T | undefined, missing: string) {
  if (value === undefined) throw new ApiError(missing);
  return value;
}

// The reads, answered from the given dataset.
function readsOf(data: MemoryDataset): Partial<DatasetApi> {
  const turns = [...(data.assistant ?? [])];
  const applies = [...(data.applied ?? [])];

  function volume(volumeId: string) {
    return found(
      data.volumes?.[volumeId],
      "volume not in the dataset's parishes"
    );
  }

  return {
    persons: async () => await Promise.resolve([...(data.persons ?? [])]),
    families: async () => await Promise.resolve(data.families ?? []),
    person: async ({ personId }) =>
      await Promise.resolve(
        found(data.details?.[personId], 'person not found')
      ),
    async *personLinks({ personId }) {
      yield* data.links?.[personId] ?? [];
      await Promise.resolve();
    },
    convert: async ({ citationId }) =>
      await Promise.resolve(
        found(data.conversions?.[citationId], 'citation not found')
      ),
    discard: async ({ citationId }) =>
      await Promise.resolve(
        found(data.discards?.[citationId], 'citation not found')
      ),
    findAllOnImage: async () =>
      await Promise.resolve(found(data.visionPage, 'citation not found')),
    surveyPages: async () =>
      await Promise.resolve(found(data.survey, 'volume not found')),
    async *locateVolume() {
      yield* data.locating ?? [];
      await Promise.resolve();
    },
    volumeChoices: async ({ citationId }) =>
      await Promise.resolve(
        found(data.choices?.[citationId], 'citation not found')
      ),
    volumeCitations: async ({ volumeId }) =>
      await Promise.resolve(volume(volumeId).citations),
    volumePages: async ({ volumeId, volume: label }) =>
      await Promise.resolve(pagesOf(volume(volumeId), label)),
    archives: async () => await Promise.resolve([...(data.archives ?? [])]),
    bookList: async () => await Promise.resolve([...(data.bookList ?? [])]),
    personBooks: async ({ personId }) =>
      await Promise.resolve([...(data.books?.[personId] ?? [])]),
    archiveCitations: async () =>
      await Promise.resolve(
        Object.fromEntries(
          Object.entries(data.volumes ?? {})
            .filter(([, v]) => v.citations.length > 0)
            .map(([id, v]) => [id, v.citations.length])
        )
      ),
    volume: async ({ volumeId }) => {
      const shown = volume(volumeId);
      return await Promise.resolve({
        images: Array.from({ length: shown.images }, (_, i) =>
          viewerUrl(volumeId, `${volumeId}-f${i + 1}`)
        ),
        archive: shown.archive ?? null
      });
    },
    volumeRescan: async (volumeId) => {
      const { images, rescan } = volume(volumeId);
      return await Promise.resolve(
        rescan === undefined ? null : { cached: images, ...rescan }
      );
    },
    // The new Astia filming replaces the old filming, as a switch does.
    switchFilming: async ({ volumeId }) => {
      const shown = volume(volumeId);
      if (shown.rescan !== undefined) {
        shown.images = shown.rescan.images;
        delete shown.rescan;
      }
      return await Promise.resolve(
        Array.from({ length: shown.images }, (_, i) =>
          viewerUrl(volumeId, `${volumeId}-2-f${i + 1}`)
        )
      );
    },
    photos: async () =>
      await Promise.resolve(structuredClone(Object.values(data.photos ?? {}))),
    changes: async () => await Promise.resolve([...(data.changes ?? [])]),
    reminders: async () => await Promise.resolve([...(data.reminders ?? [])]),
    places: async () => await Promise.resolve([...(data.places ?? [])]),
    async *ask() {
      yield* turns.shift() ?? [];
      await Promise.resolve();
    },
    applyProposal: async () =>
      await Promise.resolve(found(applies.shift(), 'Nothing to apply.'))
  };
}

// The addresses of Images and Photos. They are not calls.
const ADDRESSES: Pick<
  DatasetApi,
  'imageUrl' | 'thumbUrl' | 'mediaUrl' | 'photoThumbUrl'
> = {
  imageUrl: (volumeId, n, retry) =>
    `memory:image/${volumeId}/${n}${retry === 0 ? '' : `?retry=${retry}`}`,
  thumbUrl: (volumeId, n) => `memory:thumb/${volumeId}/${n}`,
  mediaUrl: (storedPath) => `memory:media/${storedPath}`,
  photoThumbUrl: (storedPath) => `memory:media/${storedPath}`
};

function streamed(name: string) {
  return (
    name in OPERATIONS &&
    OPERATIONS[name as keyof typeof OPERATIONS].answer === 'lines'
  );
}

export function memoryDatasetApi(
  data: MemoryDataset = {},
  { down = false, answers = {} }: MemoryOptions = {}
): MemoryDatasetApi {
  const calls: Call[] = [];
  const reads = readsOf(data) as Record<string, Given | undefined>;
  const copied: Partial<DatasetApi> = { ...answers };
  const given = copied as Record<string, Given | undefined>;
  const addresses = ADDRESSES as Record<string, Given>;

  // The answer comes one turn later, as over HTTP. An abort during that time
  // wins, as `settled` makes it win there.
  async function answer(give: Given | undefined, args: unknown[]) {
    const signal = args.find((a) => a instanceof AbortSignal);
    try {
      await Promise.resolve();
      if (down) throw new ApiError(NOT_RESPONDING);
      const value = await give?.(...args);
      signal?.throwIfAborted();
      return value;
    } catch (err) {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- the abort's own reason
      if (signal?.aborted === true) throw signal.reason;
      throw err;
    }
  }

  // Each line comes one turn later, as in a stream. An abort during that time
  // wins.
  async function* lines(give: Given | undefined, args: unknown[]) {
    const signal = args.find((a) => a instanceof AbortSignal);
    await Promise.resolve();
    if (down) throw new ApiError(NOT_RESPONDING);
    const from = give?.(...args) as AsyncIterable<unknown> | undefined;
    for await (const line of from ?? []) {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- the abort's own reason
      if (signal?.aborted === true) throw signal.reason;
      yield line;
    }
  }

  function inputsOf(name: string) {
    return calls.filter((c) => c.name === name).map((c) => c.input);
  }

  const target: Partial<MemoryDatasetApi> = {};
  return new Proxy(target as MemoryDatasetApi, {
    get(_, name): unknown {
      if (name === 'calls') return calls;
      if (name === 'inputsOf') return inputsOf;
      // The object is not a promise, so `then` is not one of its calls.
      if (typeof name !== 'string' || name === 'then') return undefined;
      if (name in addresses) return addresses[name];
      const give = given[name] ?? reads[name];
      return (...args: unknown[]) => {
        const input = args[0] instanceof AbortSignal ? undefined : args[0];
        calls.push({ name, input });
        return streamed(name) ? lines(give, args) : answer(give, args);
      };
    },
    // A test can set the answer of a call from then on.
    set(_, name, value): boolean {
      if (typeof name !== 'string') return false;
      given[name] = value as Given;
      return true;
    }
  });
}
