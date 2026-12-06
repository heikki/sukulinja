// The sources, Entries and Citations of a sync. The sync makes the Citations of
// each twin here the same as the Citations of the person there, and the Facts
// that they support the same. A source is the same source in both datasets when
// it has the same title. An Entry is the same Entry when it has the same place
// on the same Image (ADR-0026). A Citation is the same Citation when it cites
// the same thing in the same words. A changed Citation goes, and the new one
// comes.
//
// A person with no twin keeps their Citations, because the people part decides
// about that person. A source or an Entry here that is not there goes when no
// Citation uses it any more. The sync does not bring the notes of a source or a
// Citation, or the Citations of a family.

import type { Database } from 'bun:sqlite';

import { pairFacts } from './facts';
import { readTree } from './read';
import type { FactData } from './read';
import type { Run } from './run';

const SOURCE_FIELDS = [
  'title',
  'author',
  'publisher',
  'text',
  'data_events'
] as const;

const ENTRY_PLACE = [
  'volume_id',
  'image',
  'box_left',
  'box_top',
  'box_width',
  'box_height'
] as const;

const ENTRY_FIELDS = [
  ...ENTRY_PLACE,
  'page',
  'event',
  'text',
  'volume',
  'file_id',
  'date',
  'life_date',
  'place',
  'book_page'
] as const;

const CITATION_FIELDS = [
  'page',
  'event',
  'role',
  'quality',
  'data_date',
  'text',
  'link_volume_id',
  'link_volume',
  'link_image',
  'link_file_id',
  'link_box_left',
  'link_box_top',
  'link_box_width',
  'link_box_height',
  'link_by'
] as const;

type Value = string | number | null;

type Row<K extends string> = { id: number } & Record<K, Value>;

type SourceRow = Row<(typeof SOURCE_FIELDS)[number] | 'xref'>;
type EntryRow = Row<(typeof ENTRY_FIELDS)[number]> & {
  source_id: number | null;
};
type CitationRow = Row<(typeof CITATION_FIELDS)[number]> & {
  person: number;
  source_id: number | null;
  entry_id: number | null;
  sort_order: number;
};

export interface CitationsData {
  sources: SourceRow[];
  entries: EntryRow[];
  citations: CitationRow[];
  // The Facts that each Citation supports.
  supports: Array<{ fact: number; citation: number }>;
}

// The sources, the Entries, the Citations of people and their support.
export function readCitations(db: Database): CitationsData {
  function all<T>(sql: string) {
    return db.query<T, []>(sql).all();
  }
  return {
    sources: all<SourceRow>(
      `SELECT id, xref, ${SOURCE_FIELDS.join(', ')} FROM sources ORDER BY id`
    ),
    entries: all<EntryRow>(
      `SELECT id, source_id, ${ENTRY_FIELDS.join(', ')} FROM entries
       ORDER BY id`
    ),
    citations: all<CitationRow>(
      `SELECT id, scope_id AS person, source_id, entry_id, sort_order,
         ${CITATION_FIELDS.join(', ')}
       FROM citations WHERE scope_type = 'person' ORDER BY id`
    ),
    supports: all<{ fact: number; citation: number }>(
      `SELECT fc.fact_id AS fact, fc.citation_id AS citation
       FROM fact_citations fc JOIN citations c ON c.id = fc.citation_id
       WHERE c.scope_type = 'person' ORDER BY fc.rowid`
    )
  };
}

function placeOf(e: EntryRow) {
  return ENTRY_PLACE.map((k) => e[k]).join('|');
}

function same<K extends string>(
  a: Record<K, Value>,
  b: Record<K, Value>,
  fields: readonly K[]
) {
  return fields.every((k) => a[k] === b[k]);
}

// What a Citation cites, in one string: its source title, its Entry and its
// own fields.
function citedBy(data: CitationsData) {
  const titles = new Map(data.sources.map((s) => [s.id, s.title]));
  const places = new Map(data.entries.map((e) => [e.id, placeOf(e)]));
  return (c: CitationRow) =>
    JSON.stringify([
      c.source_id === null ? null : (titles.get(c.source_id) ?? null),
      c.entry_id === null ? null : (places.get(c.entry_id) ?? null),
      ...CITATION_FIELDS.map((k) => c[k])
    ]);
}

function writer(db: Database) {
  function run(sql: string, values: Value[]) {
    db.run(sql, values);
  }
  function inserted(sql: string, values: Value[]) {
    return db
      .query<{ id: number }, Value[]>(`${sql} RETURNING id`)
      .get(...values)!.id;
  }
  const xrefTaken = db.prepare<{ id: number }, [string]>(
    'SELECT id FROM sources WHERE xref = ?'
  );
  function freeXref(xref: string) {
    for (let n = 1; ; n += 1) {
      const next = n === 1 ? xref : `${xref.replace(/@$/u, '')}_${n}@`;
      if (xrefTaken.get(next) === null) return next;
    }
  }
  function set(fields: readonly string[]) {
    return fields.map((k) => `${k} = ?`).join(', ');
  }
  function marks(n: number) {
    return Array.from({ length: n }, () => '?').join(', ');
  }
  return {
    addSource(s: SourceRow) {
      return inserted(
        `INSERT INTO sources (xref, ${SOURCE_FIELDS.join(', ')})
         VALUES (${marks(SOURCE_FIELDS.length + 1)})`,
        [freeXref(String(s.xref)), ...SOURCE_FIELDS.map((k) => s[k])]
      );
    },
    editSource(id: number, s: SourceRow) {
      run(`UPDATE sources SET ${set(SOURCE_FIELDS)} WHERE id = ?`, [
        ...SOURCE_FIELDS.map((k) => s[k]),
        id
      ]);
    },
    addEntry(e: EntryRow, sourceId: number | null) {
      return inserted(
        `INSERT INTO entries (source_id, ${ENTRY_FIELDS.join(', ')})
         VALUES (${marks(ENTRY_FIELDS.length + 1)})`,
        [sourceId, ...ENTRY_FIELDS.map((k) => e[k])]
      );
    },
    editEntry(id: number, e: EntryRow, sourceId: number | null) {
      run(
        `UPDATE entries SET source_id = ?, ${set(ENTRY_FIELDS)} WHERE id = ?`,
        [sourceId, ...ENTRY_FIELDS.map((k) => e[k]), id]
      );
    },
    addCitation(
      c: CitationRow,
      at: { person: number; source: number | null; entry: number | null }
    ) {
      return inserted(
        `INSERT INTO citations (scope_type, scope_id, source_id, entry_id,
           sort_order, ${CITATION_FIELDS.join(', ')})
         VALUES ('person', ${marks(CITATION_FIELDS.length + 4)})`,
        [
          at.person,
          at.source,
          at.entry,
          c.sort_order,
          ...CITATION_FIELDS.map((k) => c[k])
        ]
      );
    },
    order(id: number, sortOrder: number) {
      run('UPDATE citations SET sort_order = ? WHERE id = ?', [sortOrder, id]);
    },
    removeCitation(id: number) {
      run("DELETE FROM notes WHERE owner_type = 'citation' AND owner_id = ?", [
        id
      ]);
      run('DELETE FROM citations WHERE id = ?', [id]);
    },
    support(fact: number, citation: number, on: boolean) {
      run(
        on
          ? 'INSERT OR IGNORE INTO fact_citations (fact_id, citation_id) VALUES (?, ?)'
          : 'DELETE FROM fact_citations WHERE fact_id = ? AND citation_id = ?',
        [fact, citation]
      );
    },
    // The sources and Entries that nothing here uses, and that are not there.
    removeUnused(keepSources: Set<number>, keepEntries: Set<number>) {
      const entries = db
        .query<{ id: number }, []>(
          `SELECT id FROM entries WHERE id NOT IN
             (SELECT entry_id FROM citations WHERE entry_id IS NOT NULL)`
        )
        .all()
        .filter((e) => !keepEntries.has(e.id));
      for (const e of entries) run('DELETE FROM entries WHERE id = ?', [e.id]);
      const sources = db
        .query<{ id: number }, []>(
          `SELECT id FROM sources WHERE id NOT IN
             (SELECT source_id FROM citations WHERE source_id IS NOT NULL)
           AND id NOT IN
             (SELECT source_id FROM entries WHERE source_id IS NOT NULL)`
        )
        .all()
        .filter((s) => !keepSources.has(s.id));
      for (const s of sources) {
        run("DELETE FROM notes WHERE owner_type = 'source' AND owner_id = ?", [
          s.id
        ]);
        run('DELETE FROM sources WHERE id = ?', [s.id]);
      }
      return { entries: entries.length, sources: sources.length };
    }
  };
}

type Writer = ReturnType<typeof writer>;

// The id here of each source there, and of each Entry there.
function syncBooks(run: Run, write: Writer, there: CitationsData) {
  const { report } = run;
  const here = readCitations(run.db);
  const sourceByTitle = new Map(here.sources.map((s) => [s.title, s]));
  const sources = new Map<number, number>();
  for (const s of there.sources) {
    const had = sourceByTitle.get(s.title);
    if (had === undefined) {
      sources.set(s.id, write.addSource(s));
      report.citations.sources += 1;
    } else {
      sources.set(s.id, had.id);
      if (same(had, s, SOURCE_FIELDS)) continue;
      write.editSource(had.id, s);
      report.citations.sources += 1;
    }
  }
  const entryByPlace = new Map(here.entries.map((e) => [placeOf(e), e]));
  const entries = new Map<number, number>();
  for (const e of there.entries) {
    const source =
      e.source_id === null ? null : (sources.get(e.source_id) ?? null);
    const had = entryByPlace.get(placeOf(e));
    if (had === undefined) {
      entries.set(e.id, write.addEntry(e, source));
      report.citations.entries += 1;
    } else {
      entries.set(e.id, had.id);
      if (same(had, e, ENTRY_FIELDS) && had.source_id === source) continue;
      write.editEntry(had.id, e, source);
      report.citations.entries += 1;
    }
  }
  return { sources, entries };
}

function groupBy<T>(items: T[], key: (t: T) => number) {
  const groups = new Map<number, T[]>();
  for (const t of items) {
    const list = groups.get(key(t)) ?? [];
    list.push(t);
    groups.set(key(t), list);
  }
  return groups;
}

// The id here of an id there, or null.
function mapped(ids: Map<number, number>, id: number | null) {
  return id === null ? null : (ids.get(id) ?? null);
}

interface Cites {
  write: Writer;
  books: ReturnType<typeof syncBooks>;
  citedThere: (c: CitationRow) => string;
  citedHere: (c: CitationRow) => string;
  // The id here of each Citation there. The sync fills it.
  citations: Map<number, number>;
}

// Makes the Citations of one twin the same as there. The result counts the new
// and the removed Citations.
function citeTwin(
  cites: Cites,
  person: number,
  there: CitationRow[],
  here: CitationRow[]
) {
  const { write, books, citations } = cites;
  const free = here.map((c) => ({ c, cited: cites.citedHere(c) }));
  const counts = { added: 0, removed: 0 };
  for (const c of there) {
    const cited = cites.citedThere(c);
    const at = free.findIndex((f) => f.cited === cited);
    if (at < 0) {
      const id = write.addCitation(c, {
        person,
        source: mapped(books.sources, c.source_id),
        entry: mapped(books.entries, c.entry_id)
      });
      citations.set(c.id, id);
      counts.added += 1;
      continue;
    }
    const pair = free.splice(at, 1)[0]!.c;
    citations.set(c.id, pair.id);
    if (pair.sort_order !== c.sort_order) write.order(pair.id, c.sort_order);
  }
  for (const { c } of free) write.removeCitation(c.id);
  counts.removed = free.length;
  return counts;
}

// The id here of each Citation there on a twin. Each twin gets one Change
// that counts their new and removed Citations.
function syncCited(
  run: Run,
  write: Writer,
  there: CitationsData,
  books: ReturnType<typeof syncBooks>
) {
  const { report } = run;
  const here = readCitations(run.db);
  const cites: Cites = {
    write,
    books,
    citedThere: citedBy(there),
    citedHere: citedBy(here),
    citations: new Map()
  };
  const hereOf = groupBy(here.citations, (c) => c.person);
  const thereOf = groupBy(there.citations, (c) => c.person);
  for (const [t, h] of run.twins.persons) {
    const counts = citeTwin(
      cites,
      h,
      thereOf.get(t) ?? [],
      hereOf.get(h) ?? []
    );
    if (counts.added + counts.removed === 0) continue;
    report.citations.added += counts.added;
    report.citations.removed += counts.removed;
    run.changed({
      on: { personId: h },
      what: { kind: 'citations', from: report.from, ...counts }
    });
  }
  return cites.citations;
}

// The id here of each Fact there of a twin person or a twin family.
function factsHere(run: Run) {
  const now = readTree(run.db);
  const facts = new Map<number, number>();
  function pair(there: FactData[] | undefined, here: FactData[] | undefined) {
    for (const [t, h] of pairFacts(there ?? [], here ?? []).pairs) {
      facts.set(t.id, h.id);
    }
  }
  for (const [t, h] of run.twins.persons) {
    pair(run.there.persons.get(t)?.facts, now.persons.get(h)?.facts);
  }
  for (const [t, h] of run.twins.families) {
    pair(run.there.families.get(t)?.facts, now.families.get(h)?.facts);
  }
  return facts;
}

// The support of the Citations of twins becomes the same as there.
function syncSupport(
  run: Run,
  write: Writer,
  there: CitationsData,
  citations: Map<number, number>
) {
  const facts = factsHere(run);
  const wanted = new Set<string>();
  for (const s of there.supports) {
    const fact = facts.get(s.fact);
    const citation = citations.get(s.citation);
    if (fact !== undefined && citation !== undefined) {
      wanted.add(`${fact}:${citation}`);
    }
  }
  const ofTwins = new Set(citations.values());
  const had = new Set(
    readCitations(run.db)
      .supports.filter((s) => ofTwins.has(s.citation))
      .map((s) => `${s.fact}:${s.citation}`)
  );
  const { report } = run;
  function toggle(key: string, on: boolean) {
    const [fact, citation] = key.split(':').map(Number);
    write.support(fact!, citation!, on);
    report.citations.supports += 1;
  }
  for (const key of wanted) if (!had.has(key)) toggle(key, true);
  for (const key of had) if (!wanted.has(key)) toggle(key, false);
}

export function syncCitations(run: Run, there: CitationsData) {
  const write = writer(run.db);
  const books = syncBooks(run, write, there);
  const citations = syncCited(run, write, there, books);
  syncSupport(run, write, there, citations);
  const gone = write.removeUnused(
    new Set(books.sources.values()),
    new Set(books.entries.values())
  );
  const { report } = run;
  report.citations.sources += gone.sources;
  report.citations.entries += gone.entries;
}
