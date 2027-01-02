// This module opens the church books of the install: Astia, SSHY, Storage, the
// page numbers and the parishes. Every dataset shares them.

import type { Database } from 'bun:sqlite';
import { join } from 'node:path';

import { memoryKeyStore } from '@/server/common/key-store';
import type { KeyStore } from '@/server/common/key-store';

import { AstiaError, openAstia } from './astia/astia';
import type { Astia, ImageRef } from './astia/astia';
import { openParishes } from './astia/parishes';
import type { Parishes } from './astia/parishes';
import { openBookList } from './book-list';
import type { BookList, CitedVolumes } from './book-list';
import { installBooks, parishBooks, storedNow } from './church-books';
import { openImages } from './images';
import { openPersonBooks } from './person-books';
import type { PersonLife } from './person-books';
import { sharedOperations } from './shared-operations';
import { openImageSources } from './sshy/image-sources';
import { openLogin } from './sshy/login';
import { sshyOperations } from './sshy/operations';
import { openSshy } from './sshy/sshy';
import type { Sshy } from './sshy/sshy';
import { openStorage } from './storage';
import type { DownloadOptions } from './storage';
import { openVolumeFacts } from './volume-facts';
import { volumesView } from './volumes-view';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface BooksOptions {
  // By default, it uses HTTP and keeps answers in the data folder.
  astia?: Astia;
  // The store of the login at SSHY. Without it, the app asks SSHY for nothing
  // until a person gives a login, and forgets the login at the end of the run.
  sshyLogin?: KeyStore;
  // By default, it uses HTTP.
  sshy?: Sshy;
  // By default, these are the parishes of the data folder.
  parishes?: Parishes;
  // The app sets it, and tests do not.
  warmUp?: boolean;
  // By default, the pace is slow.
  downloads?: DownloadOptions;
  // Only the app sets it.
  chooseFolder?: () => Promise<string | null>;
}

// Asks Astia about the Volumes that use SSHY, now and each day. The sources ask
// about one Volume once a week.
function checkDaily(sources: { checkAstia: () => Promise<void> }) {
  function check() {
    void sources.checkAstia().catch(() => undefined);
  }
  check();
  setInterval(check, DAY_MS).unref();
}

// `citedImages` gives the Images of a Volume that the Citations of any dataset
// link to. It throws when Astia does not answer.
export function openBooks(
  root: string,
  options: BooksOptions,
  citedImages: (volumeId: string) => Promise<number[]>
) {
  const parishes = options.parishes ?? openParishes(root);
  const login = openLogin(options.sshyLogin ?? memoryKeyStore(), root);
  const sshy =
    options.sshy ??
    openSshy(join(root, '.sshy-cache'), async () => await login.get());
  const sources = openImageSources({
    astia: options.astia ?? openAstia(join(root, '.astia-cache')),
    sshy,
    login,
    parishes,
    root,
    numbered: async ({ id, label }, readings) => {
      await facts.saveIndex(id, label, readings);
    }
  });
  const { astia } = sources;
  if (options.warmUp === true) checkDaily(sources);
  const storage = openStorage({
    astia,
    root,
    citedImages,
    downloads: options.downloads
  });
  // The Scan viewer showed the Image of the Box just before this call.
  async function sizeOf(at: ImageRef) {
    return await storage.images.sizeOf(at);
  }
  const images = openImages({
    astia,
    parishes,
    sizeOf,
    kept: async (at) => await storage.images.citable(at)
  });
  const personBooks = openPersonBooks({ astia, parishes });
  // The Offload folder also keeps the page numbers.
  const facts = openVolumeFacts(root, {
    astia,
    offload: storage.folderFacts,
    parishes: () => parishes.archives()
  });
  function syncFolder() {
    void facts.syncFolder().catch(() => undefined);
  }
  syncFolder();
  const volumes = { astia, storage: storage.volumes };

  // The function leaves out a list when Astia does not answer for it.
  async function answered(lists: BookList[]) {
    const all = await Promise.all(
      lists.map(async (list) => {
        try {
          return await list.all();
        } catch (err) {
          if (err instanceof AstiaError) return null;
          throw err;
        }
      })
    );
    return all.filter((l) => l !== null);
  }

  return {
    // The parishes, the church books, their downloads and Storage.
    operations: {
      ...sharedOperations({
        astia,
        parishes,
        storage: storage.volumes,
        chooseFolder: options.chooseFolder,
        folderSet: syncFolder
      }),
      ...sshyOperations(login, sshy, () => {
        void sources.warm();
      })
    },

    astia,
    parishes,
    images,
    // The Images on this computer, or from Astia or SSHY.
    storedImages: storage.images,
    facts,
    usesSshy: sources.uses,
    atSshy: sources.atSshy,

    // The Book list of a dataset. `cited` tells what its Citations link into.
    bookList: (db: Database, cited: CitedVolumes) =>
      openBookList(db, {
        ...cited,
        books: async (archiveId, keep) =>
          await parishBooks(volumes, archiveId, keep),
        titleOf: async (archiveId) => await images.titleOf(archiveId),
        storedNow: async (volume) => await storedNow(volumes, volume)
      }),

    // The Volumes view: the Book list, then the lists of the other datasets,
    // then the other Volumes on this computer. Each has its fill from Storage.
    volumesView: async (list: BookList, elsewhere: () => Promise<BookList[]>) =>
      await volumesView({
        listed: async () => await list.all(),
        elsewhere: async () => await answered(await elsewhere()),
        here: async () => await installBooks(volumes, parishes.archives()),
        pagesOf: async (volumeId) => await facts.numbering(volumeId),
        storage: async () => await storage.volumes.status()
      }),

    // Each Expected entry has the Volumes that it fits.
    booksFor: async (life: PersonLife) => await personBooks.booksFor(life)
  };
}
