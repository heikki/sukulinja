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

import { citedArchives, viewerUrl } from '@/server/books';
import type { Images } from '@/server/books';
import type { NewChange } from '@/server/changes/changes';
import { keyedByStamp } from '@/server/common/by-stamp';
import { createFacts } from '@/server/facts/facts';
import { createRelatives } from '@/server/persons/relatives';
import type { ConversionTarget, EntryPlacing } from '@/shared/operations';
import type {
  CitationRow,
  EntryEvent,
  VolumeCitation,
  VolumeContents
} from '@/shared/types';

import { annotated, annotationColumnsSql } from './annotations';
import { openAppCitations } from './app-citations';
import {
  churchBooksFirst,
  citationOf,
  onePerRecord,
  storedLink
} from './citation-rows';
import type { CitationDbRow, Cited } from './citation-rows';
import { datasetVersion } from './db-version';
import {
  CITATIONS_READ,
  createEntries,
  entryJoinedAt,
  entryNewcomers,
  entryTree
} from './entries';
import type { Joining } from './entries';
import type { Reader } from './myheritage';
import type { BookRef, BoxAt, References } from './references';
import { createRetext } from './retext';
import { createSupport } from './support';
import type { FactScope } from './support';

export type { EntryAt, EntryEdit, InEntry } from './entries';
export { describeRef, entryOf } from './cited-text';

type DbRow = Omit<CitationDbRow, 'annotation'>;

// The target of a Conversion, with the label of its Volume and the file of its
// Image.
type CitedAt = ConversionTarget & { volume: string; fileId: string };

// The module tells `changed` about each change that it makes to the dataset.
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
  // With `placing`, the Entry pane gives the Event and the Roles. The result
  // is the set of the new Entries of the citations.
  async function convert(book: R, placing?: EntryPlacing) {
    const rows = references.converts(book);
    if (rows.length === 0) return new Set<number>();
    const madeHere = await made.convert(rows, volumeArchive, placing);
    for (const { id } of rows) books.delete(id);
    return madeHere;
  }

  // The Entry that the citations of the record will join at the target. The
  // result is null for a new Entry. A Volume without a source in the dataset
  // gets a new source, so no Entry has it yet.
  async function joinedAt(citationId: number, at: CitedAt, event: EntryEvent) {
    const archive = await volumeArchive(at.volumeId);
    const sourceId = made.knownSource(at.volumeId, at.volume, archive);
    if (sourceId === null) return null;
    const page = viewerUrl(at.volumeId, at.fileId);
    const text = references.entryText(citationId);
    return entryJoinedAt(db, { ...at, sourceId, page, event, text });
  }

  // The people that cite the record of the reference, by their references. The
  // Conversion puts them in one Entry at the target. `citationId` is the
  // converted citation of `book`.
  async function joiningOf(
    citationId: number,
    book: R,
    at: CitedAt,
    event: EntryEvent
  ): Promise<Joining> {
    const recordKey = references.recordKey(book);
    const people = everyPerson.all().flatMap((row) => {
      const other = row.entryId === null ? bookOf(row) : null;
      return other !== null && references.recordKey(other) === recordKey
        ? [row.personId]
        : [];
    });
    return {
      recordKey,
      people: [...new Set(people)],
      entryId: await joinedAt(citationId, at, event)
    };
  }

  // Checks the Entry pane before the Conversion. The result is the record that
  // joins the Entry, or a refusal. It is null when there is no pane.
  async function placeChecked(
    citationId: number,
    book: R,
    at: CitedAt,
    placing: EntryPlacing | undefined
  ) {
    if (placing === undefined) return null;
    const joining = await joiningOf(citationId, book, at, placing.event);
    return (await entries.placeRefusal(at, placing, joining)) ?? joining;
  }

  // The reference of the citation, for a Conversion. The result is null when
  // the Citation does not exist or is not a Church-book reference. The
  // function refuses a Citation of an Entry. The Box of an Entry moves for all
  // its Citations when a person edits the Entry (ADR-0026).
  function convertible(citationId: number) {
    const row = byId.get(citationId);
    if (row === null) return null;
    if (row.entryId !== null) {
      return { rejected: 'An entry is moved by editing it.' };
    }
    return bookOf(row);
  }

  // Sets the Entry of the converted citation to the Entry pane. `fresh` holds
  // the new Entries of the Conversion. The result is a refusal, or null.
  async function placeConverted(
    citationId: number,
    placing: EntryPlacing,
    joining: Joining,
    fresh: ReadonlySet<number>
  ) {
    const entryId = byId.get(citationId)?.entryId ?? null;
    if (entryId === null) return null;
    const placed = await entries.place(entryId, placing, joining, {
      fresh: fresh.has(entryId)
    });
    return placed !== null && 'rejected' in placed ? placed : null;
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
    // Church books come first by year, then the others in the recorded order.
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
    // result. The result is null or a refusal as for `convertible`. With
    // `placing`, the Entry also gets the data of the Entry pane. The function
    // first checks the pane on the Entry as the Conversion will leave it. Thus
    // a refusal saves nothing.
    async convert(
      citationId: number,
      target: ConversionTarget,
      placing?: EntryPlacing
    ) {
      const book = convertible(citationId);
      if (book === null || 'rejected' in book) return book;
      const checked = await images.imageToCite(target, await citableArchives());
      if ('rejected' in checked) return checked;
      const at = { ...target, ...checked };
      const joining = await placeChecked(citationId, book, at, placing);
      if (joining !== null && 'rejected' in joining) return joining;
      const result = await references.convert(book, target, checked.volume);
      if ('rejected' in result) return result;
      const fresh = await convert(book, placing);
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
      if (placing === undefined || joining === null) return result;
      const placed = await placeConverted(citationId, placing, joining, fresh);
      return placed ?? result;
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

    // The result is null as for `convert`.
    async volumeChoices(citationId: number) {
      const book = churchBookOf(citationId);
      return book === null ? null : await references.volumeChoices(book);
    },

    // The Church-book references that resolve into the Volume, one for each
    // person and record. Then come the Citations of its Images. A Volume with
    // no links gives none. The function throws when Astia does not answer.
    inVolume,

    // The function throws when Astia does not answer.
    countInArchive,

    stamp,

    // The most cited archive is first.
    churchBookArchives,

    volumeArchive,

    // Asks Astia in the background for the archives of the references
    // (Images.warmUp).
    async warmUp() {
      await images.warmUp(await archives().catch(() => []));
    },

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
