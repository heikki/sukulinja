// The entry point of the Citations context for the rest of the app. No file
// outside this folder imports another file in it. Tests use testing.ts.

import type { Database } from 'bun:sqlite';
import { join } from 'node:path';

import {
  AstiaError,
  installBooks,
  openAstia,
  openBookList,
  openImages,
  openImageSources,
  openLogin,
  openParishes,
  openPersonBooks,
  openSshy,
  openStorage,
  openVolumeFacts,
  parishBooks,
  sharedOperations,
  sshyOperations,
  storedNow,
  volumesView
} from '@/server/books';
import type {
  Astia,
  BookList,
  DownloadOptions,
  ImageRef,
  Parishes,
  PersonLife,
  Sshy
} from '@/server/books';
import type { NewChange } from '@/server/changes/changes';
import { memoryKeyStore } from '@/server/common/key-store';
import type { KeyStore } from '@/server/common/key-store';
import { Refusal } from '@/server/common/operations';

import { routeShared } from './astia-routes';
import { createCitations } from './citations';
import type { Citations } from './citations';
import { openScanFolder, pacedImages, switchFilming } from './myheritage';
import { citationOperations } from './operations';
import type { FactScope } from './support';
import { openVision } from './vision';
import type { VisionReaders } from './vision';

export { claudeVision } from './vision';
export type { SpendingReader, VisionReaders } from './vision';
export { annotated, openAnnotations } from './annotations';
export type { Annotation, Annotations, CitationLink } from './annotations';
export { PUBLISHER as ASTIA_PUBLISHER } from './app-citations';
export {
  CITATIONS_READ,
  gatherEntries,
  putBookPages,
  putEntryFields
} from './entries';
export {
  CITATION_COLUMNS,
  citationRowWriter,
  ENTRY_OWN,
  ENTRY_PLACE,
  readCitationRows,
  SOURCE_COLUMNS
} from './rows';
export type {
  CitationRow,
  CitationRows,
  CitationRowWriter,
  EntryRow,
  SourceRow
} from './rows';
export { createSupport, dropUnownedSupport, openSupport } from './support';
export type { FactScope } from './support';
export { BAPTISM_COLLECTION, collectionOf } from './myheritage';

const DAY_MS = 24 * 60 * 60 * 1000;

interface Options {
  // By default, it uses HTTP and keeps answers in the data folder.
  astia?: Astia;
  // The store of the login at SSHY. Without it, the app asks SSHY for nothing
  // until a person gives a login, and forgets the login at the end of the run.
  sshyLogin?: KeyStore;
  // By default, it uses HTTP.
  sshy?: Sshy;
  // By default, these are the parishes of the data folder.
  parishes?: Parishes;
  // The datasets with Conversions that a new scan of a Volume must keep.
  datasets: () => Promise<Database[]>;
  changed?: (db: Database, change: NewChange) => void;
  // The app sets it, and tests do not.
  warmUp?: boolean;
  // Without it, the app refuses a Vision Match.
  vision?: VisionReaders;
  // By default, the pace is slow.
  downloads?: DownloadOptions;
  // It is not set outside the app.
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

export function openCitations(root: string, options: Options) {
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
  // The offload folder also keeps them.
  const facts = openVolumeFacts(root, {
    astia,
    offload: storage.folderFacts,
    parishes: () => parishes.archives()
  });
  void facts.syncFolder().catch(() => undefined);
  const folder = openScanFolder(facts, { astia, parishes, images });
  // One queue for every search, so the searches do not overload Astia together.
  const paced = pacedImages(storage.images);
  // SSHY gives its Images to its members only. So the app sends none of them to
  // a vision model.
  async function visionImage(...[at, region]: Parameters<typeof paced>) {
    if (await sources.uses(at.volumeId)) {
      throw new Refusal(409, "Vision Match doesn't read images from SSHY.");
    }
    return await paced(at, region);
  }
  // The module keeps readings on disk, so it does not ask the same question
  // twice.
  const readings = join(root, '.vision-readings');

  const vision = openVision({
    readers: options.vision,
    image: visionImage,
    readings,
    facts
  });

  // A switch to a new filming leaves out all of them.
  async function kept() {
    return await folder.kept(await options.datasets());
  }

  // The Citations of each dataset, made once for its Database. Its operations
  // make them, or a question about every dataset makes them first.
  const made = new WeakMap<Database, Citations>();
  function citationsOf(db: Database) {
    let citations = made.get(db);
    if (citations === undefined) {
      const references = folder.references(db);
      citations = createCitations(db, {
        images,
        references,
        changed: (change) => options.changed?.(db, change)
      });
      made.set(db, citations);
    }
    return citations;
  }

  // The function throws when Astia does not answer.
  async function citedImages(volumeId: string) {
    const rows = await Promise.all(
      (await options.datasets()).map(
        async (db) => await citationsOf(db).inVolume(volumeId)
      )
    );
    const cited = rows
      .flat()
      .flatMap((row) => ('image' in row.link ? [row.link.image] : []));
    return [...new Set(cited)];
  }

  const lists = new WeakMap<Database, BookList>();
  function bookListOf(db: Database) {
    let list = lists.get(db);
    if (list === undefined) {
      const citations = citationsOf(db);
      list = openBookList(db, {
        books: async (archiveId, keep) =>
          await parishBooks(
            { astia, storage: storage.volumes },
            archiveId,
            keep
          ),
        titleOf: async (archiveId) => await images.titleOf(archiveId),
        archives: async () => await citations.churchBookArchives(),
        countInArchive: async (archiveId) =>
          await citations.countInArchive(archiveId),
        stamp: async () => await citations.stamp(),
        storedNow: async (volume) =>
          await storedNow({ storage: storage.volumes }, volume)
      });
      lists.set(db, list);
    }
    return list;
  }

  // The function leaves out a list when Astia does not answer for it.
  async function listsBesides(db: Database) {
    const others = (await options.datasets()).filter((d) => d !== db);
    const all = await Promise.all(
      others.map(async (d) => {
        try {
          return await bookListOf(d).all();
        } catch (err) {
          if (err instanceof AstiaError) return null;
          throw err;
        }
      })
    );
    return all.filter((l) => l !== null);
  }

  return {
    // The parishes, the church books, their downloads and Storage. Every
    // dataset shares them.
    operations: {
      ...sharedOperations({
        astia,
        parishes,
        storage: storage.volumes,
        chooseFolder: options.chooseFolder,
        folderSet: () => {
          void facts.syncFolder().catch(() => undefined);
        }
      }),
      ...sshyOperations(login, sshy, () => {
        void sources.warm();
      })
    },

    // The Astia Images and the new scan of a Volume. Every dataset shares them.
    // The result is null for any other path.
    route: async (req: Request, pathname: string) =>
      await routeShared({ astia, images: storage.images, kept }, req, pathname),

    // The module opens them once for each Database.
    forDataset(db: Database) {
      function changed(change: NewChange) {
        options.changed?.(db, change);
      }
      const citations = citationsOf(db);
      const bookList = bookListOf(db);
      if (options.warmUp === true) void citations.warmUp();
      // `volume` is its label. Every dataset then sees the new filming, and
      // this dataset records a Change.
      async function switchTo(volumeId: string, volume: string) {
        const { urls, rescan } = await switchFilming(
          { astia, images: storage.images, kept },
          volumeId
        );
        if (rescan !== null) {
          const { cached: from, images: to, stale } = rescan;
          changed({
            on: null,
            what: {
              kind: 'switch-filming',
              ...{ volume, from, to, stale: stale.length }
            }
          });
        }
        return urls;
      }
      return {
        operations: citationOperations(citations, {
          vision,
          pages: facts,
          switchFilming: switchTo,
          atSshy: sources.atSshy
        }),
        bookList,
        // The Volumes view: the Book list, then the lists of the other
        // datasets, then the other Volumes on this computer. Each has its fill
        // from Storage.
        volumesView: async () =>
          await volumesView({
            listed: async () => await bookList.all(),
            elsewhere: async () => await listsBesides(db),
            here: async () =>
              await installBooks(
                { astia, storage: storage.volumes },
                parishes.archives()
              ),
            pagesOf: async (volumeId) => await facts.numbering(volumeId),
            storage: async () => await storage.volumes.status()
          }),
        // Each Expected entry has the Volumes that it fits.
        booksFor: async (life: PersonLife) => await personBooks.booksFor(life),
        ofPerson: (personId: number) => citations.ofPerson(personId),
        citationOf: (citationId: number) => citations.ofId(citationId),
        // The reason that the Citation cannot support a Fact of the scope
        // (ADR-0037).
        supportRefusal: (citationId: number, of: FactScope) =>
          citations.supportRefusal(citationId, of),
        replaced: async (at: {
          volumeId: string;
          image: number;
          fileId: string;
        }) => await images.replaced(at)
      };
    }
  };
}

export type DatasetCitations = ReturnType<
  ReturnType<typeof openCitations>['forDataset']
>;
