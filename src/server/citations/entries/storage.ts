// The storage of an Entry (ADR-0026). An Entry has its own row with its Box,
// its Event and its Transcription. The row is there one time, for any number of
// Citations. Only this folder and `annotations.ts` know the columns that an
// Entry holds for its Citations.

import type { Database, SQLQueryBindings } from 'bun:sqlite';

import { isEntryEvent } from '@/common/entry-events';
import type { EntryEvent, EntryFields } from '@/common/entry-events';
import type { Box } from '@/common/types';

// The Citation columns that an Entry holds instead, with the Entry name of
// each. A Citation of an Entry keeps them empty. The exception is a text that
// is different from the text of the Entry. For example, the text of a converted
// reference names its person.
export const HELD = [
  ['source_id', 'source_id'],
  ['page', 'page'],
  ['event', 'event'],
  ['text', 'text'],
  ['link_volume_id', 'volume_id'],
  ['link_volume', 'volume'],
  ['link_image', 'image'],
  ['link_file_id', 'file_id'],
  ['link_box_left', 'box_left'],
  ['link_box_top', 'box_top'],
  ['link_box_width', 'box_width'],
  ['link_box_height', 'box_height']
] as const;

const OWN = [
  'id',
  'scope_type',
  'scope_id',
  'role',
  'quality',
  'data_date',
  'sort_order',
  'entry_id'
] as const;

// The citations table for reads. Each Citation of an Entry gets the Entry
// columns in its own columns, except an own text, and its Box drawn by hand.
// Use it in FROM instead of `citations`. Only writes name the table itself.
export const CITATIONS_READ = `(SELECT ${OWN.map((c) => `c.${c}`).join(', ')},
  ${HELD.map(([own, held]) =>
    own === 'text'
      ? `CASE WHEN e.id IS NULL THEN c.text ELSE COALESCE(c.text, e.text) END AS text`
      : `CASE WHEN e.id IS NULL THEN c.${own} ELSE e.${held} END AS ${own}`
  ).join(',\n  ')},
  CASE WHEN e.id IS NULL THEN c.link_by ELSE 'hand' END AS link_by
  FROM citations c LEFT JOIN entries e ON e.id = c.entry_id)`;

// Removes the Entries that no Citation cites any more. Thus the removal of the
// last Citation of an Entry removes the Entry.
export function dropUncitedEntries(db: Database) {
  db.run(
    `DELETE FROM entries WHERE id NOT IN
       (SELECT entry_id FROM citations WHERE entry_id IS NOT NULL)`
  );
}

// The values of a new Entry: its source, its text and its location.
export interface NewEntry {
  sourceId: number;
  page: string;
  event: string | null;
  text: string | null;
  volumeId: string;
  volume: string;
  image: number;
  fileId: string;
  box: Box;
  // True when the Entry must not use an Entry with the same values.
  fresh?: boolean;
}

// A stored Entry: its location, its Event, and its dates and place (ADR-0033).
// The Event is null when nobody chose one.
export interface StoredEntry {
  volumeId: string;
  volume: string;
  image: number;
  fileId: string;
  box: Box;
  event: EntryEvent | null;
  fields: EntryFields;
}

// The Citation of a person for an Entry, with the Role of the person and the
// text. The text is the text of the Entry, unless the Citation has its own.
export interface EntryCitation {
  id: number;
  personId: number;
  role: string | null;
  text: string | null;
}

export function openEntries(db: Database) {
  const insert = db.prepare(
    `INSERT INTO entries (source_id, page, event, text, volume_id, volume,
       image, file_id, box_left, box_top, box_width, box_height)
     VALUES ($sourceId, $page, $event, $text, $volumeId, $volume, $image,
       $fileId, $left, $top, $width, $height)`
  );
  const alike = db.prepare<{ id: number }, SQLQueryBindings>(
    `SELECT id FROM entries WHERE source_id IS $sourceId AND page IS $page
       AND event IS $event AND text IS $text AND volume_id = $volumeId
       AND volume = $volume AND image = $image AND file_id = $fileId
       AND box_left = $left AND box_top = $top AND box_width = $width
       AND box_height = $height
     ORDER BY id LIMIT 1`
  );
  const relocate = db.prepare(
    `UPDATE entries SET page = $page, volume_id = $volumeId,
       volume = $volume, image = $image, file_id = $fileId,
       box_left = $left, box_top = $top, box_width = $width,
       box_height = $height
     WHERE id = $id`
  );
  const entryOf = db.prepare<
    Omit<StoredEntry, 'box' | 'event' | 'fields'> &
      Box &
      EntryFields & { event: string | null },
    [number]
  >(
    `SELECT volume_id AS volumeId, volume, image, file_id AS fileId, event,
       box_left AS left, box_top AS top, box_width AS width,
       box_height AS height, date, life_date AS lifeDate, place,
       book_page AS page
     FROM entries WHERE id = ?`
  );
  const setFields = db.prepare(
    `UPDATE entries SET date = $date, life_date = $lifeDate,
       place = $place, book_page = $page WHERE id = $id`
  );
  const ofCitation = db.prepare<{ id: number }, [number]>(
    'SELECT entry_id AS id FROM citations WHERE id = ? AND entry_id IS NOT NULL'
  );
  const transcribe = db.prepare('UPDATE entries SET text = ? WHERE id = ?');
  const ownWords = db.prepare(
    'UPDATE citations SET text = NULL WHERE entry_id = ?'
  );
  const citing = db.prepare<EntryCitation, [number]>(
    `SELECT c.id, c.scope_id AS personId, c.role,
       COALESCE(c.text, e.text) AS text
     FROM citations c JOIN entries e ON e.id = c.entry_id
     WHERE c.entry_id = ? ORDER BY c.id`
  );
  const setRole = db.prepare('UPDATE citations SET role = ? WHERE id = ?');
  // Moves the notes and media of a Citation to another Citation when its Entry
  // is replaced.
  const passNotes = db.prepare(
    "UPDATE notes SET owner_id = ?2 WHERE owner_type = 'citation' AND owner_id = ?1"
  );
  const passMedia = db.prepare(
    "UPDATE media_links SET scope_id = ?2 WHERE scope_type = 'citation' AND scope_id = ?1"
  );
  const setEvent = db.prepare('UPDATE entries SET event = ? WHERE id = ?');

  function boxParams(box: Box) {
    return {
      $left: box.left,
      $top: box.top,
      $width: box.width,
      $height: box.height
    };
  }

  return {
    // Stores the Entry and gives its id. Without `fresh`, it uses an Entry with
    // the same values, as `gatherEntries` does.
    create(e: NewEntry) {
      const params = {
        $sourceId: e.sourceId,
        $page: e.page,
        $event: e.event,
        $text: e.text,
        $volumeId: e.volumeId,
        $volume: e.volume,
        $image: e.image,
        $fileId: e.fileId,
        ...boxParams(e.box)
      };
      const known = e.fresh === true ? null : alike.get(params);
      if (known !== null) return known.id;
      return Number(insert.run(params).lastInsertRowid);
    },

    // The location, the Box and the Event of the Entry, or null when the Entry
    // does not exist.
    entryOf(id: number) {
      const row = entryOf.get(id);
      if (row === null) return null;
      const { left, top, width, height, event, ...rest } = row;
      const { date, lifeDate, place, page, ...at } = rest;
      const entry: StoredEntry = {
        ...at,
        event: isEntryEvent(event) ? event : null,
        box: { left, top, width, height },
        fields: { date, lifeDate, place, page }
      };
      return entry;
    },

    // The Entry that the Citation cites, or null.
    ofCitation(citationId: number) {
      return ofCitation.get(citationId)?.id ?? null;
    },

    // The Citations of the Entry, in the order of creation, each with its text.
    citationsOf(id: number) {
      return citing.all(id);
    },

    // Moves the own notes and media of a Citation to the Citation `to`.
    passOn(from: number, to: number) {
      passNotes.run(from, to);
      passMedia.run(from, to);
    },

    // Sets the Role of the person in the Entry of the Citation.
    setRole(citationId: number, role: string | null) {
      setRole.run(role, citationId);
    },

    // Sets the dates, the place and the page number, as the book writes them
    // (ADR-0033, ADR-0039).
    setFields(id: number, f: EntryFields) {
      setFields.run({
        $id: id,
        $date: f.date,
        $lifeDate: f.lifeDate,
        $place: f.place,
        $page: f.page
      });
    },

    // Sets the Event of the Entry, as a person chose it in the Entry pane
    // (ADR-0033).
    setEvent(id: number, event: EntryEvent) {
      setEvent.run(event, id);
    },

    // Sets the text of the Entry for all its Citations. No Citation keeps its
    // own text.
    setText(id: number, text: string | null) {
      transcribe.run(text, id);
      ownWords.run(id);
    },

    // Moves the Entry to another location in its Volume, for all its Citations.
    // The location is the Image, its address and the Box.
    move(id: number, to: Omit<NewEntry, 'sourceId' | 'event' | 'text'>) {
      relocate.run({
        $id: id,
        $page: to.page,
        $volumeId: to.volumeId,
        $volume: to.volume,
        $image: to.image,
        $fileId: to.fileId,
        ...boxParams(to.box)
      });
    }
  };
}
