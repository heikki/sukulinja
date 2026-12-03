// Gathers the Citations of an Image that the app made into Entries (ADR-0026).
// It also merges the Entries of one entry. The import and the Conversion run
// it. The schema steps that did this in the past keep their own copies
// (ADR-0018).

import type { Database } from 'bun:sqlite';

import type { Box, EntryEvent, EntryFields } from '@/common/types';

import { placeEntryRoles } from './roles';
import { HELD, openEntries } from './storage';

// The Citations of an Image that the app made and that cite no Entry yet. They
// are by hand, with a Box, as a Conversion makes them from a reference
// (ADR-0016). Citations with the same values in all Entry columns are one
// group.
function looseSql(ids: readonly number[] | undefined) {
  const only =
    ids === undefined ? '' : ` AND id IN (${ids.map(Number).join(', ')})`;
  return `entry_id IS NULL AND link_by = 'hand'
  AND link_image IS NOT NULL AND link_file_id IS NOT NULL
  AND link_box_left IS NOT NULL${only}`;
}

const ALIKE = HELD.map(([own, held]) => `e.${held} IS c.${own}`).join(' AND ');

// Makes each Citation of an Image that the app made cite an Entry. A Citation
// with the same values as an Entry cites that Entry. The rest get one Entry for
// each group with the same values. The Entry columns on the Citations become
// empty. Then the function merges the Entries of one entry (`mergeEntries`). It
// puts the people of a baptism in their Roles (`placeEntryRoles`). The import
// runs it on all Citations. The Conversion runs it on the converted `ids`, so a
// reference with a failed conversion stays a reference. Then only a new Entry
// of these Citations merges into another Entry (ADR-0038). Only the Entries of
// these Citations get Roles. A Conversion with the Roles of an Entry pane sets
// `roles` to false, because the pane gave them. With `ids`, the result is the
// set of the new Entries that stay after the merge.
export function gatherEntries(
  db: Database,
  ids?: readonly number[],
  { roles = true } = {}
) {
  const loose = looseSql(ids);
  const last = lastEntryId(db);
  db.run(
    `INSERT INTO entries (${HELD.map(([, held]) => held).join(', ')})
     SELECT DISTINCT ${HELD.map(([own]) => own).join(', ')}
     FROM citations c WHERE ${loose}
       AND NOT EXISTS (SELECT 1 FROM entries e WHERE ${ALIKE})`
  );
  db.run(
    `UPDATE citations AS c SET entry_id =
       (SELECT MIN(e.id) FROM entries e WHERE ${ALIKE})
     WHERE ${loose}`
  );
  db.run(
    `UPDATE citations SET ${HELD.map(([own]) => `${own} = NULL`).join(', ')},
       link_by = NULL
     WHERE entry_id IS NOT NULL`
  );
  if (ids === undefined) {
    mergeEntries(db);
    placeEntryRoles(db);
    return new Set<number>();
  }
  const made = new Set([...entriesOf(db, ids)].filter((id) => id > last));
  mergeEntries(db, made);
  const now = entriesOf(db, ids);
  if (roles) placeEntryRoles(db, [...now]);
  return new Set([...made].filter((id) => now.has(id)));
}

// A new Entry has an id above this id.
function lastEntryId(db: Database) {
  return db
    .query<{ id: number }, []>('SELECT COALESCE(MAX(id), 0) AS id FROM entries')
    .get()!.id;
}

function entriesOf(db: Database, ids: readonly number[]) {
  const rows = db
    .query<{ id: number }, []>(
      `SELECT DISTINCT entry_id AS id FROM citations
       WHERE entry_id IS NOT NULL AND id IN (${ids.map(Number).join(', ')})`
    )
    .all();
  return new Set(rows.map((r) => r.id));
}

interface EntryRow {
  id: number;
  key: string;
  text: string | null;
  box: Box;
}

// The overlap of two Boxes divided by the area that they cover together, from 0
// to 1.
function overlapOf(a: Box, b: Box) {
  const w =
    Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
  const h =
    Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
  if (w <= 0 || h <= 0) return 0;
  const both = w * h;
  return both / (a.width * a.height + b.width * b.height - both);
}

// Boxes with this overlap or more are drawn round the same entry.
const SAME_ENTRY = 0.6;

// Merges the Entries of one entry (ADR-0026). These are the Entries with the
// same source, page and Event on one Image, with Boxes that mostly overlap.
// Earlier, a person drew a Box for each person, or the Entries were the same
// except their text. The first Entry keeps its Box and text. A Citation of
// another Entry keeps the text of that Entry as its own, when the texts are
// different. With `made`, the function merges two Entries only when one of
// them is in `made`. Thus two older Entries that a person kept apart stay apart.
function mergeEntries(db: Database, made?: ReadonlySet<number>) {
  const rows = db
    .query<EntryRow & Box, []>(
      `SELECT id, json_array(source_id, page, event, volume_id, image,
         file_id) AS key, text, box_left AS left, box_top AS top,
         box_width AS width, box_height AS height
       FROM entries ORDER BY id`
    )
    .all();
  const keepers = new Map<string, EntryRow[]>();
  const ownText = db.prepare(
    'UPDATE citations SET text = ? WHERE entry_id = ? AND text IS NULL'
  );
  const move = db.prepare(
    'UPDATE citations SET entry_id = ? WHERE entry_id = ?'
  );
  const drop = db.prepare('DELETE FROM entries WHERE id = ?');
  // The kept Entry takes the values of the other Entry where it has no value.
  const keepPage = db.prepare(
    `UPDATE entries AS k SET
       book_page = COALESCE(k.book_page, o.book_page),
       date = COALESCE(k.date, o.date),
       life_date = COALESCE(k.life_date, o.life_date),
       place = COALESCE(k.place, o.place)
     FROM entries AS o WHERE o.id = ?1 AND k.id = ?2`
  );
  for (const { id, key, text, left, top, width, height } of rows) {
    const box = { left, top, width, height };
    const kept = keepers.get(key) ?? [];
    const keeper = kept.find(
      (k) =>
        overlapOf(k.box, box) >= SAME_ENTRY &&
        (made === undefined || made.has(id) || made.has(k.id))
    );
    if (keeper === undefined) {
      keepers.set(key, [...kept, { id, key, text, box }]);
      continue;
    }
    if (text !== keeper.text) ownText.run(text, id);
    keepPage.run(id, keeper.id);
    move.run(keeper.id, id);
    drop.run(id);
  }
}

// A Conversion gives these values to its Citations. They choose the Entry of
// the Citations.
export interface GatheredAt {
  sourceId: number;
  page: string;
  event: EntryEvent;
  text: string | null;
  volumeId: string;
  volume: string;
  image: number;
  fileId: string;
  box: Box;
}

// The Entry that new Citations with these values would join. The function
// finds it as the gathering and `mergeEntries` do. First, the gathering joins
// the first Entry with the same values in every column. Else, it merges the new
// Entry into the first Entry with the same source, page, Event and Image and
// with a Box that mostly overlaps. The result is null when the Citations would
// get a new Entry. A Conversion with an Entry pane checks the pane against
// this Entry before the save (ADR-0026).
export function entryJoinedAt(db: Database, at: GatheredAt) {
  const { sourceId, page, event, volumeId, image, fileId, box } = at;
  const held: Record<(typeof HELD)[number][1], string | number | null> = {
    source_id: sourceId,
    page,
    event,
    text: at.text,
    volume_id: volumeId,
    volume: at.volume,
    image,
    file_id: fileId,
    box_left: box.left,
    box_top: box.top,
    box_width: box.width,
    box_height: box.height
  };
  const same = db
    .query<{ id: number | null }, Array<string | number | null>>(
      `SELECT MIN(id) AS id FROM entries
       WHERE ${HELD.map(([, column]) => `${column} IS ?`).join(' AND ')}`
    )
    .get(...HELD.map(([, column]) => held[column]));
  if (same?.id !== null && same?.id !== undefined) return same.id;
  const rows = db
    .query<
      { id: number } & Box,
      [number, string, string, string, number, string]
    >(
      `SELECT id, box_left AS left, box_top AS top, box_width AS width,
         box_height AS height
       FROM entries WHERE source_id = ? AND page = ? AND event = ?
         AND volume_id = ? AND image = ? AND file_id = ?
       ORDER BY id`
    )
    .all(sourceId, page, event, volumeId, image, fileId);
  return rows.find((r) => overlapOf(r, at.box) >= SAME_ENTRY)?.id ?? null;
}

// Puts the values that the import read for each Entry (ADR-0033), by a citation
// of it. After the gathering, an Entry gets the values of its first citation.
export function putEntryFields(db: Database, said: Map<number, EntryFields>) {
  const entryOf = db.prepare<{ id: number }, [number]>(
    'SELECT entry_id AS id FROM citations WHERE id = ? AND entry_id IS NOT NULL'
  );
  const entries = openEntries(db);
  const done = new Set<number>();
  for (const [citationId, fields] of said) {
    const entry = entryOf.get(citationId);
    if (entry === null || done.has(entry.id)) continue;
    done.add(entry.id);
    entries.setFields(entry.id, fields);
  }
}

// Puts the page number that the book of each Entry writes on it. The import
// read the number from a citation of the Entry (ADR-0039).
export function putBookPages(db: Database, pages: Map<number, number>) {
  const put = db.prepare(
    `UPDATE entries SET book_page = ?
     WHERE id = (SELECT entry_id FROM citations WHERE id = ?)
       AND book_page IS NULL`
  );
  for (const [citationId, page] of pages) put.run(page, citationId);
}
