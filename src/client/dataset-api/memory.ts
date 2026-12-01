// Test support: a Dataset API answering from values the test gives, so app
// state runs without a server. It keeps no copy of the app's rules. A read
// answers from the dataset given. Unknown people, Volumes and Conversions
// are refused with an ApiError in the server's words. Any other call
// answers with what the test gave for its name, or with undefined. Tests
// of the app's rules ask the app's own server instead (served.ts).
//
// Two reads do more than look up. A Volume's pages are counted from its
// pins by the app's own page numbering (common/page-numbering), not by a
// copy of it. Switching a Volume's filming puts Astia's re-scan in its
// place, as Astia does.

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
  // Its Page pins. Its pages are counted from them as the app counts them.
  pins?: NumberedPin[];
  // Its page numbers marked checked, or as none.
  mark?: PageMark;
  // Astia's re-scan of it, until it is switched to. It has its Image count
  // and the pins that switching leaves out.
  rescan?: { images: number; stale: StalePin[] };
  // The title of the archive it is in.
  archive?: string;
}

export interface MemoryDataset {
  persons?: PersonRow[];
  families?: FamilyRow[];
  // By person id.
  details?: Record<number, PersonDetails>;
  // Each person's references, by person id, in the order they resolve.
  links?: Record<number, CitationLinks[]>;
  // By Volume id.
  volumes?: Record<string, MemoryVolume>;
  // What saving a Conversion answers, by citation id.
  conversions?: Record<number, CitationLinks>;
  // What a Discard answers, by citation id.
  discards?: Record<number, CitationLinks>;
  // What looking for every estimate on an Image at once answers.
  visionPage?: VisionPageTry;
  // What a page survey answers.
  survey?: VisionSurvey;
  // What locating a Volume's estimates says, line by line.
  locating?: VolumeLocating[];
  // The Volumes each reference can be put in, by citation id.
  choices?: Record<number, VolumeChoices>;
  // Newest first.
  reminders?: Reminder[];
  // Newest first.
  changes?: Change[];
  // The places Facts name.
  places?: string[];
  // The archives the church books are in.
  archives?: ChurchBookArchive[];
  bookList?: ListedBook[];
  // The church books each person should be in, by person id.
  books?: Record<number, BookSuggestion[]>;
  // By Photo id.
  photos?: Record<number, PhotoRow>;
  // What the assistant tells of each turn asked, in turn.
  assistant?: AssistantEvent[][];
  // What each Proposal applied did, in turn.
  applied?: Applied[];
}

export interface MemoryOptions {
  // Every call fails, as when the app can't be reached.
  down?: boolean;
  // What a call answers, by its name. It wins over the dataset given.
  // A test may also set a call's answer later, as `api.persons = …`.
  answers?: Partial<DatasetApi>;
}

// One call that was made. It has the call's name and the input it was
// given. A call that takes nothing has no input.
export interface Call {
  name: string;
  input: unknown;
}

export type MemoryDatasetApi = DatasetApi & {
  // Every call made, in order. The addresses of Images and Photos aren't
  // calls.
  calls: Call[];
  // The inputs of the calls made by that name, in order.
  inputsOf: (name: keyof DatasetApi) => unknown[];
};

type Given = (...args: unknown[]) => unknown;

// An Image's address, as Astia's viewer gives it.
function viewerUrl(volumeId: string, fileId: string) {
  return `memory:viewer/?fileId=${fileId}&aineistoId=${volumeId}`;
}

// The pages the Volume's Page pins put on its Images, `label` by its
// label, counted by the app's own page numbering.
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

// The reads, answered from the dataset given.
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
    // Astia's new filming takes the old one's place, as switching does.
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

// The addresses of Images and Photos. They aren't calls.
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

  // Answered a turn later, as over HTTP. An abort meanwhile wins, as
  // `settled` makes it win there.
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

  // Each line comes a turn later, as streamed. An abort meanwhile wins.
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
      // Not a promise, so `then` isn't one of its calls.
      if (typeof name !== 'string' || name === 'then') return undefined;
      if (name in addresses) return addresses[name];
      const give = given[name] ?? reads[name];
      return (...args: unknown[]) => {
        const input = args[0] instanceof AbortSignal ? undefined : args[0];
        calls.push({ name, input });
        return streamed(name) ? lines(give, args) : answer(give, args);
      };
    },
    // A test may set what a call answers from then on.
    set(_, name, value): boolean {
      if (typeof name !== 'string') return false;
      given[name] = value as Given;
      return true;
    }
  });
}
