import type { Database, SQLQueryBindings } from 'bun:sqlite';

import { citedArchives } from '@/server/books';
import type { Images } from '@/server/books';
import { keyedByStamp } from '@/server/common/by-stamp';
import type { VolumeCitation } from '@/shared/types';

import { annotated, annotationColumnsSql } from './annotations';
import {
  churchBooksFirst,
  citationOf,
  onePerRecord,
  storedLink
} from './citation-rows';
import type { CitationDbRow, Cited } from './citation-rows';
import { datasetVersion } from './db-version';
import { CITATIONS_READ } from './entries';
import type { BookRef, References } from './references';

type DbRow = Omit<CitationDbRow, 'annotation'>;

// The reads of the Citations of a dataset: the Citations of a person, the
// citations in a Volume, and the counts in an archive. The reads keep their
// results until the dataset or the resolution of its references changes. The
// writes in citations.ts and entries/ share these reads.
export function openCitationReads<R extends BookRef>(
  db: Database,
  { images, references }: { images: Images; references: References<R> }
) {
  const toCitation = citationOf(references);
  const SELECT = `SELECT c.id, c.scope_id AS personId, s.title AS source,
    c.page, c.text, c.entry_id AS entryId,
    CASE WHEN c.entry_id IS NULL THEN NULL ELSE c.role END AS entryRole,
    CASE WHEN c.entry_id IS NULL THEN NULL ELSE c.event END AS entryEvent,
    e.date AS entryDate, e.life_date AS entryLifeDate,
    e.place AS entryPlace, e.book_page AS entryBookPage,
    c.role,
    (SELECT group_concat(fact_id) FROM fact_citations
      WHERE citation_id = c.id) AS supports,
    ${annotationColumnsSql('c')}
    FROM ${CITATIONS_READ} c LEFT JOIN sources s ON s.id = c.source_id
    LEFT JOIN entries e ON e.id = c.entry_id`;
  function query(where: string) {
    const statement = db.prepare<DbRow, SQLQueryBindings[]>(
      `${SELECT} ${where}`
    );
    return {
      all: (...params: SQLQueryBindings[]): CitationDbRow[] =>
        statement.all(...params).map(annotated),
      get: (...params: SQLQueryBindings[]) => {
        const row = statement.get(...params);
        return row === null ? null : annotated(row);
      }
    };
  }
  const ofPersonQuery = query(
    `WHERE c.scope_type = 'person' AND c.scope_id = ? ORDER BY c.sort_order`
  );
  const byId = query('WHERE c.id = ?');
  const personCitation = query(`WHERE c.scope_type = 'person' AND c.id = ?`);
  const everyPerson = query(
    `WHERE c.scope_type = 'person' ORDER BY c.scope_id, c.sort_order`
  );
  const linkedInVolume = query(
    `WHERE c.scope_type = 'person' AND c.link_volume_id = ? ORDER BY c.id`
  );
  const personExists = db.prepare<{ id: number }, [number]>(
    'SELECT id FROM persons WHERE id = ?'
  );

  // The Volume of a citation changes only at a Conversion (`forgetBooks`).
  const books = new Map<number, R | null>();
  function bookOf(row: CitationDbRow) {
    let book = books.get(row.id);
    if (book === undefined) {
      book = references.refOf(row);
      books.set(row.id, book);
    }
    return book;
  }

  function churchBookOf(citationId: number) {
    const row = byId.get(citationId);
    return row === null ? null : bookOf(row);
  }

  function cited(rows: CitationDbRow[]) {
    return rows.map((row): Cited<R> => {
      const book = bookOf(row);
      return { row, book, stored: storedLink(row, book) };
    });
  }

  // The Citations of every person. The module reads them again only after the
  // dataset changes. Callers share them, so no caller can change them.
  let everyRead: { version: string; rows: Array<Cited<R>> } | null = null;
  function everyCited() {
    const version = datasetVersion(db);
    if (everyRead?.version !== version) {
      everyRead = { version, rows: cited(everyPerson.all()) };
    }
    return everyRead.rows;
  }

  // The module keeps these for each Volume until a Conversion or a vision save
  // changes the pins.
  const kept = keyedByStamp<string, VolumeCitation[] | null>();

  async function resolveVolume(volumeId: string) {
    const church = onePerRecord(
      everyCited().filter((c): c is Cited<R> & { book: R } => c.book !== null)
    );
    const links = await references.volumeLinks(
      volumeId,
      church.map((c) => c.book)
    );
    if (links === null) return null;
    return church.flatMap((c, i): VolumeCitation[] => {
      const link = links[i];
      if (link === null || link === undefined) return [];
      return [{ personId: c.row.personId, citation: toCitation(c), link }];
    });
  }

  const {
    archives,
    churchBookArchives,
    citableArchives,
    volumeArchive,
    withArchive
  } = citedArchives(images, everyCited);

  async function storedIn(volumeId: string) {
    const rows = cited(linkedInVolume.all(volumeId)).flatMap((c) =>
      c.stored === null ? [] : [{ c, link: c.stored }]
    );
    return await Promise.all(
      rows.map(async ({ c, link }): Promise<VolumeCitation> => ({
        personId: c.row.personId,
        citation: toCitation(c),
        link: await withArchive(link)
      }))
    );
  }

  async function inVolume(volumeId: string) {
    const rows = await kept.get(
      volumeId,
      await references.stamp(),
      async () => await resolveVolume(volumeId)
    );
    // A person can open a Volume from the Church books that no reference
    // reaches. It has no one in it yet, and that is not an error.
    const church = rows ?? [];
    return [...church, ...(await storedIn(volumeId))];
  }

  // A Split reference counts in each of its candidates. A Citation of an Image
  // counts in its Volume.
  async function countAnew(archiveId: string) {
    const all = everyCited();
    const church = all.filter(
      (c): c is Cited<R> & { book: R } => c.book !== null
    );
    const linked = await references.archiveLinks(
      archiveId,
      church.map((c) => c.book)
    );
    const stored = all.flatMap((c) =>
      c.book === null && c.stored !== null ? [[c.stored.volumeId]] : []
    );
    const counts: Record<string, number> = {};
    for (const volumes of [...linked, ...stored]) {
      for (const id of new Set(volumes)) counts[id] = (counts[id] ?? 0) + 1;
    }
    return counts;
  }

  // The stamp changes with the dataset or with the resolution of its
  // references.
  async function stamp() {
    return `${datasetVersion(db)}/${await references.stamp()}`;
  }

  // The module counts again only after the dataset or the resolution of its
  // references changes.
  const counted = keyedByStamp<string, Record<string, number>>();
  async function countInArchive(archiveId: string) {
    return await counted.get(
      archiveId,
      await stamp(),
      async () => await countAnew(archiveId)
    );
  }

  // The result is null when no person has such a Citation.
  function ofId(citationId: number) {
    const row = personCitation.get(citationId);
    if (row === null) return null;
    const [c] = cited([row]);
    return { personId: row.personId, citation: toCitation(c!) };
  }

  async function listed(id: number): Promise<VolumeCitation> {
    const row = byId.get(id)!;
    const [c] = cited([row]);
    return {
      personId: row.personId,
      citation: toCitation(c!),
      link: await withArchive(c!.stored!)
    };
  }

  return {
    byId,
    everyPerson,
    personExists: (id: number) => personExists.get(id) !== null,
    bookOf,
    // A Conversion makes these citations Citations of an Image, so their
    // Volume changes.
    forgetBooks(ids: number[]) {
      for (const id of ids) books.delete(id);
    },
    churchBookOf,
    cited,
    toCitation,
    // Church books come first by year, then the others in the recorded order.
    ofPerson(personId: number) {
      return cited(ofPersonQuery.all(personId)).sort(churchBooksFirst);
    },
    ofId,
    listed,
    // The Church-book references that resolve into the Volume, one for each
    // person and record. Then come the Citations of its Images. A Volume with
    // no links gives none. The function throws when Astia does not answer.
    inVolume,
    // The function throws when Astia does not answer.
    countInArchive,
    stamp,
    archives,
    // The most cited archive is first.
    churchBookArchives,
    citableArchives,
    volumeArchive,
    withArchive
  };
}

export type CitationReads<R extends BookRef> = ReturnType<
  typeof openCitationReads<R>
>;
