// The entry point of the Citations context for the rest of the app. No file
// outside this folder imports another file in it. Tests use testing.ts.

import type { Database } from 'bun:sqlite';
import { join } from 'node:path';

import type { NewChange } from '../changes/changes';
import { routeShared } from './astia-routes';
import { AstiaError, openAstia } from './astia/astia';
import type { Astia, ImageRef } from './astia/astia';
import { installBooks, parishBooks, storedNow } from './astia/church-books';
import { openParishes } from './astia/parishes';
import type { Parishes } from './astia/parishes';
import { openBookList } from './book-list';
import type { BookList } from './book-list';
import { createCitations } from './citations';
import type { Citations } from './citations';
import { openImages } from './images';
import { openScanFolder, pacedImages, switchFilming } from './myheritage';
import { astiaRefused, citationOperations } from './operations';
import { openPersonBooks } from './person-books';
import type { PersonLife } from './person-books';
import { sharedOperations } from './shared-operations';
import { openStorage } from './storage';
import type { DownloadOptions } from './storage';
import type { FactScope } from './support';
import { openVision } from './vision';
import type { VisionReaders } from './vision';
import { openVolumeFacts } from './volume-facts';
import { volumesView } from './volumes-view';

export type { Astia } from './astia/astia';
export type { DownloadOptions } from './storage';
export { claudeVision } from './vision';
export type { SpendingReader, VisionReaders } from './vision';
export { annotated, openAnnotations } from './annotations';
export type { Annotation, Annotations, CitationLink } from './annotations';
export { PUBLISHER as ASTIA_PUBLISHER } from './app-citations';
export {
  CITATIONS_READ,
  dropUncitedEntries,
  gatherEntries,
  putBookPages,
  putEntryFields
} from './entries';
export { viewerUrl } from './astia/astia';
export { dropUnownedSupport, leaveFamilySupport, openSupport } from './support';
export type { FactScope } from './support';
export { BAPTISM_COLLECTION, collectionOf } from './myheritage';
export { astiaRefused };
export type { PersonLife } from './person-books';

interface Options {
  // The Astia client. By default, it uses HTTP and keeps answers in the data
  // folder.
  astia?: Astia;
  // The parishes with known church books. By default, these are the parishes of
  // the data folder.
  parishes?: Parishes;
  // The datasets with Conversions that a new scan of a Volume must keep.
  datasets: () => Promise<Database[]>;
  // Gets each change that the Citations make to a dataset.
  changed?: (db: Database, change: NewChange) => void;
  // When true, each opened dataset asks Astia in the background for the data
  // that its references resolve against. The app sets it, and tests do not.
  warmUp?: boolean;
  // The vision model for the Vision Match of the Scan viewer. Without it, the
  // app refuses a Vision Match.
  vision?: VisionReaders;
  // The pace of church book downloads from Astia. By default, the pace is slow.
  downloads?: DownloadOptions;
  // The folder picker of the app, for the offload folder. It is not set outside
  // the app.
  chooseFolder?: () => Promise<string | null>;
}

// Opens the Citations of the data folder at `root`, for every dataset in it.
export function openCitations(root: string, options: Options) {
  const astia = options.astia ?? openAstia(join(root, '.astia-cache'));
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
  const parishes = options.parishes ?? openParishes(root);
  const images = openImages({
    astia,
    parishes,
    sizeOf,
    kept: async (at) => await storage.images.citable(at)
  });
  const personBooks = openPersonBooks({ astia, parishes });
  // The Volume facts. The offload folder also keeps them.
  const facts = openVolumeFacts(root, {
    astia,
    offload: storage.folderFacts,
    parishes: () => parishes.archives()
  });
  void facts.syncFolder().catch(() => undefined);
  const folder = openScanFolder(facts, { astia, parishes, images });
  // One queue for every search, so the searches do not overload Astia together.
  const visionImage = pacedImages(storage.images);
  // The module keeps readings on disk, so it does not ask the same question
  // twice.
  const readings = join(root, '.vision-readings');

  const vision = openVision({
    readers: options.vision,
    image: visionImage,
    readings,
    facts
  });

  // The pins on the Astia Images: the pins of the data folder and the
  // Conversions of every dataset. A switch to a new filming leaves out all of
  // them.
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

  // The Images of the Volume that Citations of any dataset link, by number. The
  // function throws when Astia does not answer.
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

  // The Book list of each dataset, made once for its Database.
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

  // The Book list of every dataset except `db`. The function leaves out a list
  // when Astia does not answer for it.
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
    operations: sharedOperations({
      astia,
      parishes,
      storage: storage.volumes,
      chooseFolder: options.chooseFolder,
      folderSet: () => {
        void facts.syncFolder().catch(() => undefined);
      }
    }),

    // The Astia Images and the new scan of a Volume. Every dataset shares them.
    // The result is null for any other path.
    route: async (req: Request, pathname: string) =>
      await routeShared({ astia, images: storage.images, kept }, req, pathname),

    // The Citations of one dataset, resolved against the scans. The module
    // opens them once for each Database.
    forDataset(db: Database) {
      function changed(change: NewChange) {
        options.changed?.(db, change);
      }
      const citations = citationsOf(db);
      const bookList = bookListOf(db);
      if (options.warmUp === true) void citations.warmUp();
      // Switches the Volume to the new Astia filming. `volume` is its label.
      // Every dataset then sees the new filming, and this dataset records a
      // Change.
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
        // The operations on the Citations of the dataset.
        operations: citationOperations(citations, {
          switchFilming: switchTo,
          findAllOnImage: async (citationIds, at, model) =>
            await vision.findAllOnImage(citations, { citationIds, at }, model),
          surveyPages: async (volumeId, volume, model, fresh) =>
            await vision.surveyPages(
              citations,
              { volumeId, volume, fresh },
              model
            ),
          locateVolume: (volumeId, volume, model) =>
            vision.locateVolume(citations, { volumeId, volume }, model),
          pages: facts
        }),
        // The Book list of the dataset. It also adds and removes Volumes.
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
        // The church books that the Facts of a person point to. Each Expected
        // entry has the Volumes that it fits.
        booksFor: async (life: PersonLife) => await personBooks.booksFor(life),
        // The Citations of the person, as the panel lists them.
        ofPerson: (personId: number) => citations.ofPerson(personId),
        // A Citation by its id, with its person.
        citationOf: (citationId: number) => citations.ofId(citationId),
        // The reason that the Citation cannot support a Fact of the scope
        // (ADR-0037).
        supportRefusal: (citationId: number, of: FactScope) =>
          citations.supportRefusal(citationId, of),
        // True when a Re-scan replaced the file of the Image.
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
