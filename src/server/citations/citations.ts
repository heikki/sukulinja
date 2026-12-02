// The Citations of a dataset. The module gives the Citations of each person as
// the panel shows them. For the Church-book references among them, it gives
// their Links, their Conversions, and the Volume citations that the Scan viewer
// lists.
//
// The References port tells which Citations are references, once for each row.
// So a row that the panel marks as a church book always gets a line of Links,
// and no other row gets one. A Citation of an Astia Image also counts as a
// church book, for example a Citation made in the app. It has no reference to
// resolve, and its Link is the Conversion stored on it.

import type { Database, SQLQueryBindings } from 'bun:sqlite';

import { isEntryEvent } from '@/common/entry-events';
import type { EntryFields } from '@/common/entry-events';
import type { ConversionTarget } from '@/common/operations';
import type {
  CitationRow,
  Link,
  VolumeCitation,
  VolumeContents
} from '@/common/types';

import type { NewChange } from '../changes/changes';
import { createFacts } from '../facts/facts';
import { createRelatives } from '../persons/relatives';
import { annotated, annotationColumnsSql } from './annotations';
import type { Annotation } from './annotations';
import { openAppCitations } from './app-citations';
import { viewerUrl, volumeYears } from './astia/astia';
import { citedArchives } from './cited-archives';
import { describeRef, entriesOf } from './cited-text';
import { datasetVersion } from './db-version';
import {
  CITATIONS_READ,
  createEntries,
  entryNewcomers,
  entryTree
} from './entries';
import type { Images } from './images';
import type { Reader } from './myheritage';
import type { BookRef, BoxAt, References } from './references';
import { createRetext } from './retext';
import { createSupport } from './support';
import type { FactScope } from './support';
import { citationText } from './text';

interface CitationDbRow {
  id: number;
  personId: number;
  source: string | null;
  page: string | null;
  text: string | null;
  // The ids of the Facts that it supports, separated by commas. The value is
  // null when it supports none.
  supports: string | null;
  // The Entry that it cites (ADR-0026), or null.
  entryId: number | null;
  entryRole: string | null;
  // The stored Event of the Entry, with its dates and place.
  entryEvent: string | null;
  entryDate: string | null;
  entryLifeDate: string | null;
  entryPlace: string | null;
  // The page number that the book writes on the Entry, when known.
  entryBookPage: number | null;
  // The Role as imported.
  role: string | null;
  annotation: Annotation;
}

function idsOf(list: string | null) {
  if (list === null) return [];
  return list
    .split(',')
    .map(Number)
    .sort((a, b) => a - b);
}

// A Citation as the panel and the Scan viewer read it. It has its Church-book
// reference, or the stored Link for a Citation of an Astia Image.
interface Cited<R extends BookRef = BookRef> {
  row: CitationDbRow;
  book: R | null;
  stored: EntryLink | null;
}

type EntryLink = Link & { precision: 'entry' };

export type { EntryAt, EntryEdit, InEntry } from './entries';
export { describeRef, entryOf } from './cited-text';

// The Link of a Citation with no Church-book reference: the stored Conversion
// at the entry. The result is null for other Citations.
function storedLink(
  row: CitationDbRow,
  book: BookRef | null
): EntryLink | null {
  const { link } = row.annotation;
  if (book !== null || link === null) return null;
  const { volumeId, volume, image, fileId, box, by } = link;
  if (image === undefined || fileId === undefined || box === undefined) {
    return null;
  }
  const url = viewerUrl(volumeId, fileId);
  const certainty = by === 'hand' ? 'hand' : 'match';
  return { volumeId, volume, url, precision: 'entry', image, box, certainty };
}

// The Event of its Entry, when the Entry pane offers that Event. Else the
// result is null.
function eventOf(row: CitationDbRow) {
  return isEntryEvent(row.entryEvent) ? row.entryEvent : null;
}

// The fields of its Entry, or null when it has no Entry.
function fieldsOf(row: CitationDbRow): EntryFields | null {
  if (row.entryId === null) return null;
  return {
    date: row.entryDate,
    lifeDate: row.entryLifeDate,
    place: row.entryPlace,
    page: row.entryBookPage
  };
}

// A Citation as the panel and the Scan viewer show it. It is a record that the
// port reads into fields, or its text.
function citationOf<R extends BookRef>(references: References<R>) {
  return function toCitation({ row, book, stored }: Cited<R>) {
    const record = references.recordOf(row);
    const citation: CitationRow = {
      id: row.id,
      source: row.source,
      reference: book === null ? null : describeRef(book),
      ...entriesOf(book, stored, row),
      page: row.page,
      record,
      text:
        record !== null || row.text === null
          ? null
          : citationText(row.text).trim(),
      churchBook: book !== null || stored !== null,
      // All Citations of one Entry share its Box.
      recordKey:
        row.entryId === null
          ? book === null
            ? `citation ${row.id}`
            : references.recordKey(book)
          : `entry ${row.entryId}`,
      citedPage: book?.page ?? null,
      cited:
        book === null
          ? null
          : { parish: book.parish, kind: book.kind, years: book.years },
      supports: idsOf(row.supports),
      entryId: row.entryId,
      event: eventOf(row),
      fields: fieldsOf(row),
      role: row.entryRole
    };
    return citation;
  };
}

// The order: church books by their first year, a Citation of an Astia Image by
// the first year of its Volume, then the others in the recorded order.
function isChurchBook(c: Cited) {
  return c.book !== null || c.stored !== null;
}

function yearOf(c: Cited) {
  const years =
    c.stored === null ? c.book?.years : volumeYears(c.stored.volume).years;
  return years?.from ?? Infinity;
}

function churchBooksFirst(a: Cited, b: Cited) {
  if (isChurchBook(a) !== isChurchBook(b)) return isChurchBook(a) ? -1 : 1;
  return yearOf(a) - yearOf(b);
}

// Keeps one row for each person and record. A person that cites the same record
// twice is in the list once.
function onePerRecord<T extends { row: CitationDbRow }>(cited: T[]) {
  const seen = new Set<string>();
  return cited.filter(({ row }) => {
    const key = `${row.personId} ${row.page}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

type DbRow = Omit<CitationDbRow, 'annotation'>;

// The data that the Citations of a dataset read. The module tells `changed`
// about each change that it makes to the dataset.
interface CitationDeps<R extends BookRef> {
  images: Images;
  references: References<R>;
  changed?: (change: NewChange) => void;
}

// The cited data of a Citation, in words. For a Citation from the app, this is
// its source and entry. Else it is its reference.
function citedText(c: CitationRow) {
  const entry = c.reference ?? c.entry;
  if (c.source === null) return entry;
  return entry === null ? c.source : `${c.source}, ${entry}`;
}

export function createCitations<R extends BookRef>(
  db: Database,
  { images, references, changed = () => undefined }: CitationDeps<R>
) {
  const made = openAppCitations(db);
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
  const support = createSupport(db, changed);

  // The Volume of a citation does not change while the module exists.
  const books = new Map<number, R | null>();
  function bookOf(row: CitationDbRow) {
    let book = books.get(row.id);
    if (book === undefined) {
      book = references.refOf(row);
      books.set(row.id, book);
    }
    return book;
  }

  // Changes the citations that a Conversion put at the entry into Citations of
  // their Image (ADR-0016). They are then not references. Each cites the source
  // of its Volume, which its archive names (ADR-0019).
  async function convert(book: R) {
    const rows = references.converts(book);
    if (rows.length === 0) return [];
    const volumes = rows.map(
      ({ id }) => byId.get(id)?.annotation.link?.volume ?? ''
    );
    await made.convert(rows, volumeArchive);
    for (const { id } of rows) books.delete(id);
    return volumes;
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
  const kept = new Map<
    string,
    { stamp: string; rows: Promise<VolumeCitation[] | null> }
  >();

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

  // The Citations of Images in the Volume, with no Church-book reference.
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
    const stamp = await references.stamp();
    let hit = kept.get(volumeId);
    if (hit?.stamp !== stamp) {
      const entry = { stamp, rows: resolveVolume(volumeId) };
      kept.set(volumeId, entry);
      // The module does not keep a failure, because Astia comes back.
      entry.rows.catch(() => kept.delete(volumeId));
      hit = entry;
    }
    // A person can open a Volume from the Church books that no reference
    // reaches. It has no one in it yet, and that is not an error.
    const church = (await hit.rows) ?? [];
    return [...church, ...(await storedIn(volumeId))];
  }

  // The number of Citations of the dataset that link into each Volume of the
  // parish archive, by Volume id. A Split reference counts in each of its
  // candidates. A Citation of an Image counts in its Volume.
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

  // The counts of each archive. The module counts again only after the dataset
  // or the resolution of its references changes.
  const counted = new Map<
    string,
    { stamp: string; counts: Promise<Record<string, number>> }
  >();
  async function countInArchive(archiveId: string) {
    const now = await stamp();
    let hit = counted.get(archiveId);
    if (hit?.stamp !== now) {
      const entry = { stamp: now, counts: countAnew(archiveId) };
      counted.set(archiveId, entry);
      // The module does not keep a failure, because Astia comes back.
      entry.counts.catch(() => {
        if (counted.get(archiveId) === entry) counted.delete(archiveId);
      });
      hit = entry;
    }
    return await hit.counts;
  }

  // One Citation of a person as the panel shows it, with its person. The result
  // is null when no person has such a Citation.
  function ofId(citationId: number) {
    const row = personCitation.get(citationId);
    if (row === null) return null;
    const [c] = cited([row]);
    return { personId: row.personId, citation: toCitation(c!) };
  }

  // The Citation as the Scan viewer lists it.
  async function listed(id: number): Promise<VolumeCitation> {
    const row = byId.get(id)!;
    const [c] = cited([row]);
    return {
      personId: row.personId,
      citation: toCitation(c!),
      link: await withArchive(c!.stored!)
    };
  }

  // Deletes a Citation and writes the Change on its person.
  function removeCitation(citationId: number) {
    const was = ofId(citationId);
    if (!made.remove(citationId)) return null;
    if (was !== null) {
      changed({
        on: { personId: was.personId },
        what: { kind: 'uncite', cited: citedText(was.citation) }
      });
    }
    return was;
  }

  const entries = createEntries(db, {
    made,
    images,
    citableArchives,
    inVolume,
    volumeArchive,
    personExists: (id) => personExists.get(id) !== null,
    support,
    tree: entryTree(db, {
      facts: createFacts(db, changed),
      support,
      volumeWhere: async (volumeId) =>
        await images.volumeWhere(volumeId, await citableArchives())
    }),
    newcomers: entryNewcomers(db, createRelatives(db, changed)),
    changed,
    listed,
    uncite: removeCitation
  });

  return {
    // Every Citation of the person. Church books come first by year, then the
    // others in the recorded order.
    ofPerson(personId: number) {
      return cited(ofPersonQuery.all(personId))
        .sort(churchBooksFirst)
        .map(toCitation);
    },

    ofId,

    // Makes the Citation of the person support a Fact of the person or of their
    // marriages, or stops the support. It writes a Change and gives the new
    // Citation. The result is null when the Citation or the Fact is not of the
    // person. The function refuses when the Citation is of an Entry and the
    // Fact is not of its owner (ADR-0037).
    support(citationId: number, factId: number, on: boolean) {
      const done = support.set(citationId, factId, on);
      if (done === false) return null;
      if (done !== true) return done;
      return ofId(citationId)?.citation ?? null;
    },

    // The reason that the Citation cannot support a Fact of the scope after a
    // person adds it (ADR-0037). The result is null when it can.
    supportRefusal: (citationId: number, of: FactScope) =>
      support.refusal(citationId, of),

    // Gives a line for each Church-book reference of the person when the
    // reference resolves. Astia is slow, so the first line does not wait for
    // the last.
    async *linksOf(personId: number) {
      function lineOf({ row, book, stored }: Cited<R>) {
        if (stored !== null) {
          return withArchive(stored).then((link) => ({
            citationId: row.id,
            links: [link]
          }));
        }
        return book === null
          ? null
          : references.resolve(book).then((resolved) => ({
              citationId: row.id,
              ...resolved
            }));
      }
      const pending = new Map(
        cited(ofPersonQuery.all(personId)).flatMap((c) => {
          const line = lineOf(c);
          return line === null ? [] : [[c.row.id, line] as const];
        })
      );
      while (pending.size > 0) {
        // eslint-disable-next-line no-await-in-loop -- in the order they resolve
        const line = await Promise.race(pending.values());
        pending.delete(line.citationId);
        yield line;
      }
    },

    // Saves a Conversion and gives the new Links of the reference and the
    // result. The result is null when the Citation does not exist or is not a
    // Church-book reference. The function refuses a Citation of an Entry. The
    // Box of an Entry moves for all its Citations when a person edits the Entry
    // (ADR-0026).
    async convert(citationId: number, target: ConversionTarget) {
      const row = byId.get(citationId);
      if (row === null) return null;
      if (row.entryId !== null) {
        return { rejected: 'An entry is moved by editing it.' };
      }
      const book = bookOf(row);
      if (book === null) return null;
      const checked = await images.imageToCite(target, await citableArchives());
      if ('rejected' in checked) return checked;
      const result = await references.convert(book, target, checked.volume);
      if ('rejected' in result) return result;
      await convert(book);
      const { volume, confirmed, citations, pagePin } = result.done;
      changed({
        on: { citationId },
        what: {
          kind: 'convert',
          at: 'entry',
          image: target.image,
          ...{ volume, confirmed, moved: false, citations, pagePin }
        }
      });
      return result;
    },

    // Removes the Box of the reference. The result is null as for `convert`. A
    // Discard of a Match only undoes the Vision Match that saved it. That save
    // wrote no Change, so the Discard writes none (ADR-0029).
    async discard(citationId: number, at: BoxAt) {
      const book = churchBookOf(citationId);
      if (book === null) return null;
      const result = await references.discard(book, at);
      if ('rejected' in result) return result;
      const { volume, match } = result.done;
      if (!match) {
        changed({
          on: { citationId },
          what: { kind: 'discard', volume, image: at.image }
        });
      }
      return result;
    },

    // Looks for the references of the citations on the Image `at` and on the
    // Images around it, with the vision model. It saves the Matches that it
    // confirms (ADR-0029). For each reference, it gives the citation id, the
    // new Links, and null for a saved Match or the reason for no Match. It
    // skips a citation that is not a reference or that is of an Entry.
    async findAllOnImage(citationIds: number[], at: BoxAt, reader: Reader) {
      const asked = citationIds.flatMap((citationId) => {
        const row = byId.get(citationId);
        const book = row !== null && row.entryId === null ? bookOf(row) : null;
        return book === null ? [] : [{ citationId, book }];
      });
      const found = await references.findAllOnImage(
        asked.map((a) => a.book),
        at,
        reader
      );
      return asked.map(({ citationId }, i) => ({ citationId, ...found[i]! }));
    },

    // The Volumes that can hold the reference. The result is null as for
    // `convert`.
    async volumeChoices(citationId: number) {
      const book = churchBookOf(citationId);
      return book === null ? null : await references.volumeChoices(book);
    },

    // The Church-book references that resolve into the Volume, one for each
    // person and record. Then come the Citations of its Images. A Volume with
    // no links gives none. The function throws when Astia does not answer.
    inVolume,

    // The number of Citations that link into each Volume of the parish archive.
    // The function throws when Astia does not answer.
    countInArchive,

    stamp,

    // The archives with church books of the dataset. The most cited archive is
    // first.
    churchBookArchives,

    // The title of the archive of the dataset that holds the Volume, or null.
    volumeArchive,

    // Asks Astia in the background for the archives of the references
    // (Images.warmUp).
    async warmUp() {
      await images.warmUp(await archives().catch(() => []));
    },

    // The Astia data of the Volume: its Images and its archive, in one request.
    // The function throws when Astia does not answer.
    async contentsOf(volumeId: string): Promise<VolumeContents> {
      const [urls, archive] = await Promise.all([
        images.urlsOf(volumeId),
        volumeArchive(volumeId)
      ]);
      return { images: urls, archive };
    },

    // Makes, edits and removes an Entry, and unnames a person in it (ADR-0026).
    entries,

    // Deletes a Citation and gives it as it was, with its person. The result is
    // null when the Citation does not exist. For a Citation of an Entry, the
    // function unnames the person in the Entry.
    uncite(citationId: number) {
      return entries.unname(citationId) ?? removeCitation(citationId);
    },

    // Writes the text of the Citation of a person: the text of its Entry, else
    // its own text.
    retext: createRetext(db, {
      editEntry: async (entryId, edit) => await entries.edit(entryId, edit),
      ofId,
      citedText,
      changed
    })
  };
}

export type Citations = ReturnType<typeof createCitations>;
