// The operations on a dataset's Citations (common/operations/citations),
// answered by its Citations.

import type { BoxAt } from '@/common/operations';
import type { CITATION_OPERATIONS } from '@/common/operations/citations';
import type {
  VisionPageTry,
  VisionSurvey,
  VolumeLocating
} from '@/common/types';

import { answered, notFound, Refusal } from '../operations';
import type { Handlers } from '../operations';
import { ASTIA_FAILED, AstiaError } from './astia/astia';
import type { Citations } from './citations';
import type { VolumeFacts } from './volume-facts';

interface Doers {
  // Switches a Volume, `volume` by its label, to Astia's new filming: its
  // Images' viewer URLs.
  switchFilming: (volumeId: string, volume: string) => Promise<string[]>;
  // Looks for the citations' references on the Image `at` at once.
  findAllOnImage: (
    citationIds: number[],
    at: BoxAt,
    model: string
  ) => Promise<VisionPageTry | { rejected: string }>;
  // Surveys how the Volume numbers its pages (ADR-0032); `fresh`, reading
  // it all again.
  surveyPages: (
    volumeId: string,
    volume: string,
    model: string,
    fresh: boolean
  ) => Promise<VisionSurvey | { rejected: string }>;
  // Locates every estimate in the Volume, its page survey first where
  // none of its pages are known (ADR-0032).
  locateVolume: (
    volumeId: string,
    volume: string,
    model: string
  ) => AsyncIterable<VolumeLocating>;
  // The data folder's Volume facts: its Volumes' page numbers.
  pages: Pick<
    VolumeFacts,
    'pagesOn' | 'numbering' | 'setImagePage' | 'clearPages' | 'mark'
  >;
}

// A request to Astia that fails is refused (502), in words the Scan viewer
// can show. Anything else that is thrown is a bug, and is thrown on.
function refusedForAstia(err: unknown): never {
  if (err instanceof AstiaError) throw new Refusal(502, ASTIA_FAILED);
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- the error is thrown on as it was caught
  throw err;
}

function isLines(answer: unknown): answer is AsyncIterable<unknown> {
  return (
    typeof answer === 'object' &&
    answer !== null &&
    Symbol.asyncIterator in answer
  );
}

// The lines, once the first has come. A failure of Astia before the first
// line is refused (502). After that, the lines have begun and nothing can
// be refused.
async function firstLineRefused(lines: AsyncIterable<unknown>) {
  const each = lines[Symbol.asyncIterator]();
  const first = await each.next().catch(refusedForAstia);
  async function* all() {
    if (first.done === true) return;
    yield first.value;
    yield* { [Symbol.asyncIterator]: () => each };
  }
  return all();
}

// The answer, with a failure of Astia refused (502).
async function answerRefused(answer: unknown) {
  const out = await Promise.resolve(answer).catch(refusedForAstia);
  return isLines(out) ? await firstLineRefused(out) : out;
}

// Each handler of the table is refused (502) when Astia fails while it
// answers. A handler that streams is refused only before its first line.
export function astiaRefused<T>(handlers: Handlers<T>): Handlers<T> {
  const each = handlers as Record<string, (...args: unknown[]) => unknown>;
  const wrapped = Object.fromEntries(
    Object.entries(each).map(([name, handle]) => [
      name,
      async (...args: unknown[]) => {
        try {
          return await answerRefused(handle(...args));
        } catch (err) {
          return refusedForAstia(err);
        }
      }
    ])
  );
  return wrapped as Handlers<T>;
}

// A refusal to change a Volume's page numbers is refused (409) in its
// words.
function refused(result: { rejected: string } | null) {
  if (result !== null) throw new Refusal(409, result.rejected);
}

export function citationOperations(
  citations: Citations,
  { switchFilming, findAllOnImage, surveyPages, locateVolume, pages }: Doers
): Handlers<typeof CITATION_OPERATIONS> {
  // The Volume's pages, and what's known of its numbering.
  async function volumePagesOf(volumeId: string, volume: string) {
    const [images, numbering] = await Promise.all([
      pages.pagesOn(volumeId, volume),
      pages.numbering(volumeId)
    ]);
    return { images, numbering };
  }

  return astiaRefused<typeof CITATION_OPERATIONS>({
    // Astia is slow and throttled, so a person's citations share one
    // streamed request rather than holding a connection each.
    personLinks: ({ personId }) => citations.linksOf(personId),

    async convert({ citationId, at }) {
      const { resolution } = answered(
        await citations.convert(citationId, at),
        'citation'
      );
      return { citationId, ...resolution };
    },

    async discard({ citationId, at }) {
      const { resolution } = answered(
        await citations.discard(citationId, at),
        'citation'
      );
      return { citationId, ...resolution };
    },

    async citeEntry({ at, people }) {
      const { text, ...where } = at;
      return answered(
        await citations.entries.make(where, text, people),
        'person'
      );
    },

    entryOffers: async (asked) => await citations.entries.lines(asked),

    async editEntry({ entryId, edit }) {
      return answered(
        await citations.entries.edit(entryId, edit),
        'entry or person'
      );
    },

    async retext({ citationId, text }) {
      answered(await citations.retext(citationId, text), 'citation');
    },

    deleteEntry({ entryId }) {
      if (citations.entries.remove(entryId) === null) throw notFound('entry');
    },

    uncite({ citationId }) {
      if (citations.uncite(citationId) === null) throw notFound('citation');
    },

    support: ({ citationId, factId, on }) =>
      answered(citations.support(citationId, factId, on), 'citation or fact'),

    findAllOnImage: async ({ citationIds, at, model }) =>
      answered(await findAllOnImage(citationIds, at, model), 'citation'),

    surveyPages: async ({ volumeId, volume, model, fresh }) =>
      answered(await surveyPages(volumeId, volume, model, fresh), 'volume'),

    locateVolume: ({ volumeId, volume, model }) =>
      locateVolume(volumeId, volume, model),

    volumeChoices: async ({ citationId }) =>
      answered(await citations.volumeChoices(citationId), 'citation'),

    volumeCitations: async ({ volumeId }) => await citations.inVolume(volumeId),

    volumePages: async ({ volumeId, volume }) =>
      await volumePagesOf(volumeId, volume),

    async setImagePage({ volumeId, volume, image, pages: set }) {
      refused(await pages.setImagePage({ volumeId, volume, image }, set));
      return await volumePagesOf(volumeId, volume);
    },

    async clearVolumePages({ volumeId, volume }) {
      refused(await pages.clearPages(volumeId));
      return await volumePagesOf(volumeId, volume);
    },

    async markPages({ volumeId, as }) {
      await pages.mark(volumeId, as);
      return await pages.numbering(volumeId);
    },

    archives: async () => await citations.churchBookArchives(),

    archiveCitations: async ({ archiveId }) =>
      await citations.countInArchive(archiveId),

    volume: async ({ volumeId }) => await citations.contentsOf(volumeId),

    switchFilming: async ({ volumeId, volume }) =>
      await switchFilming(volumeId, volume)
  });
}
