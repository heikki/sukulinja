// A dataset's Citations: each person's, as the panel shows them, and for the
// Church-book references among them their Links, their Conversions, and the
// Volume's citations the Scan viewer lists. Which Citations are references
// is the References port's to say, once per row, so a row the panel marks
// as a church book always gets a line of Links, and no other row does. A
// Citation citing an Astia Image counts as one too, such as one made in the
// app: it has no reference to resolve, and its Link is the Conversion stored on
// it.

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
  // The Fact ids it supports, comma separated; null for none.
  supports: string | null;
  // The Entry it cites (ADR-0026), or null.
  entryId: number | null;
  entryRole: string | null;
  // The Event the Entry records, as stored, and its dates and place.
  entryEvent: string | null;
  entryDate: string | null;
  entryLifeDate: string | null;
  entryPlace: string | null;
  // The page number the book writes on the Entry, where known.
  entryBookPage: number | null;
  // As imported.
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

// A Citation as the panel and the Scan viewer read it: its Church-book
// reference, or for one citing an Astia Image, the Link stored on it.
interface Cited<R extends BookRef = BookRef> {
  row: CitationDbRow;
  book: R | null;
  stored: EntryLink | null;
}

type EntryLink = Link & { precision: 'entry' };

export type { EntryAt, EntryEdit, InEntry } from './entries';
export { describeRef, entryOf } from './cited-text';

// The Link of a Citation with no Church-book reference: the Conversion at the
// entry stored on it. Null for any other.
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

// The Event its Entry records, one the Entry pane offers; null for none.
function eventOf(row: CitationDbRow) {
  return isEntryEvent(row.entryEvent) ? row.entryEvent : null;
}

// What its Entry says; null for none.
function fieldsOf(row: CitationDbRow): EntryFields | null {
  if (row.entryId === null) return null;
  return {
    date: row.entryDate,
    lifeDate: row.entryLifeDate,
    place: row.entryPlace,
    page: row.entryBookPage
  };
}

// A Citation as the panel and the Scan viewer show it: a record the port
// reads into its fields, or its text.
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
      // Those citing one Entry share its Box.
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

// Church books by their first year, a Citation of an Astia Image by its
// Volume's, then the others in recorded order.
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

// A one-line text, or null for none.
// One row per person and record: a person citing the same record twice is
// listed once.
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

// A dataset's Citations, with the Images they can cite and the MyHeritage
// references they make.
// What the dataset's Citations read, and `changed`, told of each change
// they make to the dataset.
interface CitationDeps<R extends BookRef> {
  images: Images;
  references: References<R>;
  changed?: (change: NewChange) => void;
}

// What a Citation cites, in words: its source and entry, for one the app
// made, or its reference.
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

  // The Volume a citation is in doesn't change under a module.
  const books = new Map<number, R | null>();
  function bookOf(row: CitationDbRow) {
    let book = books.get(row.id);
    if (book === undefined) {
      book = references.refOf(row);
      books.set(row.id, book);
    }
    return book;
  }

  // Turns the citations a Conversion put at the entry into Citations of
  // their Image (ADR-0016), which are then no references.
  // The Volume each converted is in, by its label. Each cites its Volume's
  // source, named by its archive (ADR-0019).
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

  // Every person's Citations, read again only once the dataset has
  // changed. Callers share them, so none may change them.
  let everyRead: { version: string; rows: Array<Cited<R>> } | null = null;
  function everyCited() {
    const version = datasetVersion(db);
    if (everyRead?.version !== version) {
      everyRead = { version, rows: cited(everyPerson.all()) };
    }
    return everyRead.rows;
  }

  // Kept per Volume until a Conversion or a vision save changes the pins.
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
      // A failure isn't kept: Astia comes back.
      entry.rows.catch(() => kept.delete(volumeId));
      hit = entry;
    }
    // A Volume none of the references reach, opened from the Church
    // books, has no one in it yet: not a mistake.
    const church = (await hit.rows) ?? [];
    return [...church, ...(await storedIn(volumeId))];
  }

  // How many of the dataset's Citations link into each of the parish
  // archive's Volumes, by its id: a Split reference counts in each of its
  // candidates, and a Citation of an Image in its Volume.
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

  // Changes with the dataset or what its references resolve to.
  async function stamp() {
    return `${datasetVersion(db)}/${await references.stamp()}`;
  }

  // Each archive's counts, counted again only once the dataset or what its
  // references resolve to has changed.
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
      // A failure isn't kept: Astia comes back.
      entry.counts.catch(() => {
        if (counted.get(archiveId) === entry) counted.delete(archiveId);
      });
      hit = entry;
    }
    return await hit.counts;
  }

  // One of a person's Citations, as the panel shows it, with whose it is;
  // null when there's no such Citation of a person.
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

  // Deletes a Citation, with its Change on its person.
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
    // Every one of the person's Citations: church books first, by year,
    // then the others in recorded order.
    ofPerson(personId: number) {
      return cited(ofPersonQuery.all(personId))
        .sort(churchBooksFirst)
        .map(toCitation);
    },

    // One of a person's Citations, as the panel shows it, with whose it
    // is; null when there's no such Citation of a person.
    ofId,

    // Makes the person's Citation support one of their Facts or their
    // marriages', or no longer, as a Change on it: the Citation as it then
    // is. Null when it isn't a person's Citation, or the Fact theirs;
    // refused when it's an Entry's and the Fact not its owner's (ADR-0037).
    support(citationId: number, factId: number, on: boolean) {
      const done = support.set(citationId, factId, on);
      if (done === false) return null;
      if (done !== true) return done;
      return ofId(citationId)?.citation ?? null;
    },

    // Why the Citation can't support a Fact of the scope once it's added
    // (ADR-0037); null when it can.
    supportRefusal: (citationId: number, of: FactScope) =>
      support.refusal(citationId, of),

    // A line for each of the person's Church-book references, as each
    // resolves: Astia is slow, so the first needn't wait for the last.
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

    // Saves a Conversion: the reference's Links as they now resolve, and what
    // it did. Null when there's no such Citation, or it isn't a Church-book
    // reference; rejected for a Citation of an Entry, whose Box moves for
    // everyone in it as the Entry is edited (ADR-0026).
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

    // Takes back the reference's Box; null as for `convert`. A Match taken
    // back only undoes the Vision Match that saved it, which wrote no
    // Change, so it writes none either (ADR-0029).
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

    // Looks for the citations' references on the Image `at` at once, and
    // on the Images around it, with the vision model, saving the Matches
    // it confirms (ADR-0029): each reference's citation id, its Links as
    // they then resolve, and null where a Match was saved, else why none
    // was. A citation that's no reference, or of an Entry, is left out.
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

    // The Volumes the reference can be put in; null as for `convert`.
    async volumeChoices(citationId: number) {
      const book = churchBookOf(citationId);
      return book === null ? null : await references.volumeChoices(book);
    },

    // The Church-book references resolving into the Volume, one per person
    // and record, then the Citations of its Images; none for a Volume no
    // one is linked into yet. Throws when Astia can't be reached.
    inVolume,

    // How many Citations link into each of the parish archive's Volumes.
    // Throws when Astia can't be reached.
    countInArchive,

    // Changes with the dataset or what its references resolve to.
    stamp,

    // The archives the dataset's church books are in, most cited first.
    churchBookArchives,

    // The title of the dataset's archive holding the Volume, or null.
    volumeArchive,

    // Asks Astia, in the background, for the archives the references are
    // in (Images.warmUp).
    async warmUp() {
      await images.warmUp(await archives().catch(() => []));
    },

    // What Astia says of the Volume: its Images and its archive, asked
    // together. Throws when Astia can't be reached.
    async contentsOf(volumeId: string): Promise<VolumeContents> {
      const [urls, archive] = await Promise.all([
        images.urlsOf(volumeId),
        volumeArchive(volumeId)
      ]);
      return { images: urls, archive };
    },

    // Makes, edits, unnames someone in and removes an Entry (ADR-0026).
    entries,

    // Deletes a Citation, and gives it as it was, with whose it was; null
    // when there's no such Citation. One of an Entry is unnamed from it.
    uncite(citationId: number) {
      return entries.unname(citationId) ?? removeCitation(citationId);
    },

    // Puts what a person's Citation says: its Entry's, else its own.
    retext: createRetext(db, {
      editEntry: async (entryId, edit) => await entries.edit(entryId, edit),
      ofId,
      citedText,
      changed
    })
  };
}

export type Citations = ReturnType<typeof createCitations>;
