import { astiaRefused } from '@/server/books';
import type { VolumeFacts } from '@/server/books';
import { answered, notFound, Refusal } from '@/server/common/operations';
import type { Handlers } from '@/server/common/operations';
import type { CITATION_OPERATIONS } from '@/shared/operations/citations';
import type { AtSshy } from '@/shared/types';

import type { Citations } from './citations';
import type { Vision } from './vision';

// The services that answer the operations besides the Citations themselves.
// `switchFilming` takes the label of the Volume as `volume`.
interface Services {
  vision: Vision;
  pages: Pick<
    VolumeFacts,
    'pagesOn' | 'numbering' | 'setImagePage' | 'clearPages' | 'mark'
  >;
  switchFilming: (volumeId: string, volume: string) => Promise<string[]>;
  atSshy: (volumeId: string) => Promise<AtSshy | null>;
}

// A refusal to change the page numbers of a Volume answers 409, with its words.
function refused(result: { rejected: string } | null) {
  if (result !== null) throw new Refusal(409, result.rejected);
}

export function citationOperations(
  citations: Citations,
  { vision, pages, switchFilming, atSshy }: Services
): Handlers<typeof CITATION_OPERATIONS> {
  async function volumePagesOf(volumeId: string, volume: string) {
    const [images, numbering] = await Promise.all([
      pages.pagesOn(volumeId, volume),
      pages.numbering(volumeId)
    ]);
    return { images, numbering };
  }

  return astiaRefused<typeof CITATION_OPERATIONS>({
    // Astia is slow and limits its rate. So the citations of a person share one
    // streamed request, and do not each hold a connection.
    personLinks: ({ personId }) => citations.linksOf(personId),

    async convert({ citationId, at }) {
      const { resolution } = answered(
        await citations.convert(citationId, at),
        'citation'
      );
      return { citationId, ...resolution };
    },

    async placeEntry({ citationId, at, entry }) {
      const { resolution } = answered(
        await citations.convert(citationId, at, entry),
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
      answered(
        await vision.findAllOnImage(citations, { citationIds, at }, model),
        'citation'
      ),

    surveyPages: async ({ volumeId, volume, model, fresh }) =>
      answered(
        await vision.surveyPages(citations, { volumeId, volume, fresh }, model),
        'volume'
      ),

    locateVolume: ({ volumeId, volume, model }) =>
      vision.locateVolume(citations, { volumeId, volume }, model),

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

    atSshy: async ({ volumeId }) => await atSshy(volumeId),

    switchFilming: async ({ volumeId, volume }) =>
      await switchFilming(volumeId, volume)
  });
}
