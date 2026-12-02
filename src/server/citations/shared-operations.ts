// The operations outside a dataset that the Citations answer
// (common/operations/app.ts):
//
// - The parishes of the install. The operations find the Astia archive of a
//   parish and choose one, for a spelling from references or for no spelling.
// - The church books of a parish and their downloads, and every Volume with
//   data on this computer. A Volume can be removed or offloaded to its cited
//   Images.
// - Storage, which keeps the Volumes.

import type { AppOperations } from '@/common/operations';
import { isWhole } from '@/common/storage';
import type { ChurchBookArchive } from '@/common/types';

import { Refusal } from '../operations';
import type { Handlers } from '../operations';
import type { Astia } from './astia/astia';
import { parishBooks } from './astia/church-books';
import { findParishArchives, isParishArchive } from './astia/parish-search';
import type { Parishes } from './astia/parishes';
import { astiaRefused } from './operations';
import { CAPS, FolderAwayError } from './storage';
import type { StorageVolumes } from './storage';

interface Sources {
  astia: Astia;
  parishes: Parishes;
  storage: StorageVolumes;
  // The folder picker of the app. It gives the chosen folder, or null. It is
  // not set outside the app.
  chooseFolder?: () => Promise<string | null>;
  // Gets a call after a person sets an offload folder, so that it fills the
  // folder.
  folderSet?: () => void;
}

export type SharedOperations = Pick<
  AppOperations,
  | 'parishes'
  | 'findParishArchives'
  | 'addParish'
  | 'removeParish'
  | 'linkSpelling'
  | 'churchBooks'
  | 'downloads'
  | 'startDownload'
  | 'stopDownload'
  | 'removeVolume'
  | 'offload'
  | 'isOffloaded'
  | 'offloadFrees'
  | 'storage'
  | 'setStorageCap'
  | 'clearStorage'
  | 'offloadFolder'
  | 'chooseOffloadFolder'
  | 'clearOffloadFolder'
>;

// A missing offload folder, or no folder, is refused. The function throws any
// other error again.
function folderAway(err: unknown): never {
  if (err instanceof FolderAwayError) {
    throw new Refusal(409, "The offload folder's drive isn't attached.");
  }
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- rethrown as caught
  throw err;
}

export function sharedOperations({
  astia,
  parishes,
  storage,
  chooseFolder,
  folderSet
}: Sources): Handlers<SharedOperations> {
  // The archive, when it is the archive of a parish in Astia.
  async function parishArchive(archiveId: string) {
    const title = await astia.archiveTitle(archiveId);
    if (title === null) {
      throw new Refusal(502, "Astia couldn't say what that archive is.");
    }
    if (!isParishArchive(title)) {
      throw new Refusal(400, `${title} isn't a parish's archive.`);
    }
  }

  return astiaRefused<SharedOperations>({
    parishes: async () =>
      await Promise.all(
        parishes
          .archives()
          .map(async (archiveId): Promise<ChurchBookArchive> => ({
            archiveId,
            title: (await astia.archiveTitle(archiveId)) ?? archiveId
          }))
      ),
    findParishArchives: async ({ name }) =>
      await findParishArchives(astia, name),
    async addParish({ archiveId }) {
      await parishArchive(archiveId);
      await parishes.add(archiveId);
    },
    async removeParish({ archiveId }) {
      if (!(await parishes.remove(archiveId))) {
        throw new Refusal(409, 'References in a tree link into this parish.');
      }
    },
    // Then every reference with the spelling resolves in that archive.
    async linkSpelling({ spelling, archiveId }) {
      await parishArchive(archiveId);
      await parishes.link(spelling, archiveId);
    },
    churchBooks: async ({ archiveId }) =>
      await parishBooks({ astia, storage }, archiveId),
    downloads: () => storage.downloads(),
    async startDownload({ volumeId }) {
      await storage.download(volumeId).catch(folderAway);
      return storage.downloads();
    },
    stopDownload({ volumeId }) {
      storage.stop(volumeId);
      return storage.downloads();
    },
    async removeVolume({ volumeId }) {
      await storage.remove(volumeId).catch(folderAway);
    },
    // Offloads only a whole Volume. A Volume that is partly here is removed
    // instead. When the drive of the folder is missing, the refusal tells that.
    // An Offloaded Volume is offloaded again, because an offload can run again.
    async offload({ volumeId }) {
      if ((await storage.folder())?.attached === false) {
        folderAway(new FolderAwayError('offload folder away'));
      }
      const { onDisk, offloaded } = await storage.of(volumeId);
      if (offloaded === null && !isWhole(onDisk)) {
        throw new Refusal(409, "The volume isn't fully downloaded.");
      }
      await storage.offload(volumeId).catch(folderAway);
    },
    isOffloaded: async ({ volumeId }) =>
      (await storage.of(volumeId)).offloaded !== null,
    // The app asks for one Volume at a time, because the cited data is slow to
    // find. The result is null when Astia does not answer.
    offloadFrees: async ({ volumeId }) => await storage.offloadFrees(volumeId),
    storage: async () => await storage.status(),
    async setStorageCap({ cap }) {
      if (!CAPS.includes(cap)) {
        throw new Refusal(400, `expected { cap } of ${CAPS.join(', ')}`);
      }
      await storage.setCap(cap);
      return await storage.status();
    },
    async clearStorage() {
      await storage.clear();
      return await storage.status();
    },
    offloadFolder: async () => await storage.folder(),
    async chooseOffloadFolder() {
      if (chooseFolder === undefined) {
        throw new Refusal(400, 'A folder is chosen in the app.');
      }
      const chosen = await chooseFolder();
      if (chosen !== null) {
        await storage.setFolder(chosen).catch(folderAway);
        folderSet?.();
      }
      return await storage.folder();
    },
    async clearOffloadFolder() {
      await storage.setFolder(null);
      return null;
    }
  });
}
