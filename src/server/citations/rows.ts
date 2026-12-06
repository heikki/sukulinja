// The rows of the sources, Entries and Citations of people, as the database
// holds them. A sync from another dataset reads them in both datasets, and
// writes them here (ADR-0043). The other modules of this folder give the
// columns. The deletes follow the same rules as a delete by hand.

import type { Database } from 'bun:sqlite';

import {
  deleteCitation,
  deleteSource,
  dropUncitedEntries
} from '@/server/common/database/records';

import { ANNOTATION_COLUMNS } from './annotations';
import { ENTRY_COLUMNS } from './entries/storage';

export const SOURCE_COLUMNS = [
  'title',
  'author',
  'publisher',
  'text',
  'data_events'
] as const;

// The columns that give the place of an Entry on its Image.
export const ENTRY_PLACE = [
  'volume_id',
  'image',
  'box_left',
  'box_top',
  'box_width',
  'box_height'
] as const;

// The columns of a Citation that a sync compares and copies. The source and
// the Entry are not in it, because their ids differ in each dataset.
export const CITATION_COLUMNS = [
  'page',
  'event',
  'text',
  'role',
  'quality',
  'data_date',
  ...ANNOTATION_COLUMNS
] as const;

type Value = string | number | null;

// The columns of an Entry other than its source.
export const ENTRY_OWN = ENTRY_COLUMNS.filter((c) => c !== 'source_id');

export type SourceRow = { id: number; xref: string } & Record<
  (typeof SOURCE_COLUMNS)[number],
  Value
>;
export type EntryRow = { id: number; source_id: number | null } & Record<
  (typeof ENTRY_COLUMNS)[number],
  Value
>;
export type CitationRow = {
  id: number;
  person: number;
  source_id: number | null;
  entry_id: number | null;
  sort_order: number;
} & Record<(typeof CITATION_COLUMNS)[number], Value>;

export interface CitationRows {
  sources: SourceRow[];
  entries: EntryRow[];
  citations: CitationRow[];
  // The Facts that each Citation supports.
  supports: Array<{ fact: number; citation: number }>;
}

export function readCitationRows(db: Database): CitationRows {
  function all<T>(sql: string) {
    return db.query<T, []>(sql).all();
  }
  return {
    sources: all<SourceRow>(
      `SELECT id, xref, ${SOURCE_COLUMNS.join(', ')} FROM sources ORDER BY id`
    ),
    entries: all<EntryRow>(
      `SELECT id, ${ENTRY_COLUMNS.join(', ')} FROM entries ORDER BY id`
    ),
    citations: all<CitationRow>(
      `SELECT id, scope_id AS person, source_id, entry_id, sort_order,
         ${CITATION_COLUMNS.join(', ')}
       FROM citations WHERE scope_type = 'person' ORDER BY id`
    ),
    supports: all<{ fact: number; citation: number }>(
      `SELECT fc.fact_id AS fact, fc.citation_id AS citation
       FROM fact_citations fc JOIN citations c ON c.id = fc.citation_id
       WHERE c.scope_type = 'person' ORDER BY fc.rowid`
    )
  };
}

function assignments(columns: readonly string[]) {
  return columns.map((k) => `${k} = ?`).join(', ');
}

function marks(n: number) {
  return Array.from({ length: n }, () => '?').join(', ');
}

function valuesOf<K extends string>(
  row: Record<K, Value>,
  columns: readonly K[]
) {
  return columns.map((k) => row[k]);
}

// Where a new Citation goes here: its person, its source and its Entry.
export interface CitationAt {
  person: number;
  source: number | null;
  entry: number | null;
}

export function citationRowWriter(db: Database) {
  function inserted(sql: string, values: Value[]) {
    return db
      .query<{ id: number }, Value[]>(`${sql} RETURNING id`)
      .get(...values)!.id;
  }
  const xrefTaken = db.prepare<{ id: number }, [string]>(
    'SELECT id FROM sources WHERE xref = ?'
  );
  // The xref from there, or the next free xref after it.
  function freeXref(xref: string) {
    for (let n = 1; ; n += 1) {
      const next = n === 1 ? xref : `${xref.replace(/@$/u, '')}_${n}@`;
      if (xrefTaken.get(next) === null) return next;
    }
  }
  return {
    addSource(s: SourceRow) {
      return inserted(
        `INSERT INTO sources (xref, ${SOURCE_COLUMNS.join(', ')})
         VALUES (${marks(SOURCE_COLUMNS.length + 1)})`,
        [freeXref(s.xref), ...valuesOf(s, SOURCE_COLUMNS)]
      );
    },
    editSource(id: number, s: SourceRow) {
      db.run(`UPDATE sources SET ${assignments(SOURCE_COLUMNS)} WHERE id = ?`, [
        ...valuesOf(s, SOURCE_COLUMNS),
        id
      ]);
    },
    addEntry(e: EntryRow, sourceId: number | null) {
      return inserted(
        `INSERT INTO entries (source_id, ${ENTRY_OWN.join(', ')})
         VALUES (${marks(ENTRY_OWN.length + 1)})`,
        [sourceId, ...valuesOf(e, ENTRY_OWN)]
      );
    },
    editEntry(id: number, e: EntryRow, sourceId: number | null) {
      db.run(
        `UPDATE entries SET source_id = ?, ${assignments(ENTRY_OWN)}
         WHERE id = ?`,
        [sourceId, ...valuesOf(e, ENTRY_OWN), id]
      );
    },
    addCitation(c: CitationRow, at: CitationAt) {
      return inserted(
        `INSERT INTO citations (scope_type, scope_id, source_id, entry_id,
           sort_order, ${CITATION_COLUMNS.join(', ')})
         VALUES ('person', ${marks(CITATION_COLUMNS.length + 4)})`,
        [
          at.person,
          at.source,
          at.entry,
          c.sort_order,
          ...valuesOf(c, CITATION_COLUMNS)
        ]
      );
    },
    // Gives the Citation the values of `c`. Its person, notes and links stay.
    editCitation(id: number, c: CitationRow) {
      db.run(
        `UPDATE citations SET sort_order = ?, ${assignments(CITATION_COLUMNS)}
         WHERE id = ?`,
        [c.sort_order, ...valuesOf(c, CITATION_COLUMNS), id]
      );
    },
    removeCitation(id: number) {
      deleteCitation(db, id);
    },
    // Removes the Entries that no Citation cites and the sources that nothing
    // uses, except the ones in `keep`. The Origin of a Photo is a use. The result counts them.
    removeUnused(keep: { sources: Set<number>; entries: Set<number> }) {
      const entries = dropUncitedEntries(db, keep.entries);
      const unused = db
        .query<{ id: number }, []>(
          `SELECT id FROM sources WHERE id NOT IN
             (SELECT source_id FROM citations WHERE source_id IS NOT NULL)
           AND id NOT IN
             (SELECT source_id FROM entries WHERE source_id IS NOT NULL)
           AND id NOT IN
             (SELECT source_id FROM media WHERE source_id IS NOT NULL)`
        )
        .all()
        .filter((s) => !keep.sources.has(s.id));
      for (const s of unused) deleteSource(db, s.id);
      return { entries, sources: unused.length };
    }
  };
}

export type CitationRowWriter = ReturnType<typeof citationRowWriter>;
