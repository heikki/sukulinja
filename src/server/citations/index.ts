// The entry point of the Citations context for the rest of the app. No file
// outside this folder imports another file in it. Tests use testing.ts.

import type { Database } from 'bun:sqlite';
import { join } from 'node:path';

import { openBooks } from '@/server/books';
import type { BookList, BooksOptions, PersonLife } from '@/server/books';
import type { NewChange } from '@/server/changes/changes';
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
export { publisherOf } from './app-citations';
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

interface Options extends BooksOptions {
  // The datasets with Conversions that a new scan of a Volume must keep.
  datasets: () => Promise<Database[]>;
  changed?: (db: Database, change: NewChange) => void;
  // Without it, the app refuses a Vision Match.
  vision?: VisionReaders;
}

export function openCitations(root: string, options: Options) {
  const books = openBooks(root, options, citedImages);
  const { astia, parishes, images, storedImages, facts } = books;
  const folder = openScanFolder(facts, { astia, parishes, images });
  // One queue for every search, so the searches do not overload Astia together.
  const paced = pacedImages(storedImages);
  // SSHY gives its Images to its members only. So the app sends none of them to
  // a vision model.
  async function visionImage(...[at, region]: Parameters<typeof paced>) {
    if (await books.usesSshy(at.volumeId)) {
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
      list = books.bookList(db, {
        archives: async () => await citations.churchBookArchives(),
        countInArchive: async (archiveId) =>
          await citations.countInArchive(archiveId),
        stamp: async () => await citations.stamp()
      });
      lists.set(db, list);
    }
    return list;
  }

  async function listsBesides(db: Database) {
    return (await options.datasets()).filter((d) => d !== db).map(bookListOf);
  }

  return {
    // The operations of the church books. Every dataset shares them.
    operations: books.operations,

    // The Astia Images and the new scan of a Volume. Every dataset shares them.
    // The result is null for any other path.
    route: async (req: Request, pathname: string) =>
      await routeShared({ astia, images: storedImages, kept }, req, pathname),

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
          { astia, images: storedImages, kept },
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
          atSshy: books.atSshy
        }),
        bookList,
        volumesView: async () =>
          await books.volumesView(bookList, async () => await listsBesides(db)),
        booksFor: async (life: PersonLife) => await books.booksFor(life),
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
