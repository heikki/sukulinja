// Adds, changes and deletes the notes of a person and of their Facts. A person
// edits them in the app. A note of a marriage Fact is a note of both spouses. Each action is a Change on the person, and sets the CHAN of the
// record of the person or family to now.

import type { Database } from 'bun:sqlite';

import type { NewChange } from '@/server/changes/changes';
import { deleteNote, touchRecord } from '@/server/common/database/records';
import { noteEditText, noteWords } from '@/shared/notes';
import type { NoteRow } from '@/shared/types';

interface StoredNote {
  id: number;
  owner_type: 'person' | 'fact';
  owner_id: number;
  // The text of the note, or of its shared note.
  text: string;
  shared_note_id: number | null;
  // The Fact of the note, for a note of a Fact.
  tag: string | null;
  scope_type: 'person' | 'family' | null;
  scope_id: number | null;
}

type NoteAnswer = { id: number } | { rejected: string } | null;

const EMPTY = { rejected: 'A note needs some text.' };

// The Facts of the person and of the families where the person is a spouse.
const FACTS_OF_PERSON = `
  SELECT f.id FROM facts f
  LEFT JOIN families fam ON f.scope_type = 'family' AND fam.id = f.scope_id
  WHERE (f.scope_type = 'person' AND f.scope_id = ?1)
    OR fam.husband_id = ?1 OR fam.wife_id = ?1`;

const NOTE_COLUMNS = `
  n.id, n.owner_type, n.owner_id, n.shared_note_id,
  COALESCE(n.text, s.text) AS text,
  f.tag, f.scope_type, f.scope_id
  FROM notes n
  LEFT JOIN shared_notes s ON s.id = n.shared_note_id
  LEFT JOIN facts f ON n.owner_type = 'fact' AND f.id = n.owner_id`;

function rowOf(n: StoredNote): NoteRow {
  return {
    id: n.id,
    factId: n.owner_type === 'fact' ? n.owner_id : null,
    text: n.text,
    shared: n.shared_note_id !== null
  };
}

export function createNotes(
  db: Database,
  changed: (change: NewChange) => void
) {
  const personExists = db.prepare<{ id: number }, [number]>(
    'SELECT id FROM persons WHERE id = ?'
  );
  const factOf = db.prepare<
    {
      id: number;
      tag: string;
      scope_type: 'person' | 'family';
      scope_id: number;
    },
    [number, number]
  >(
    `SELECT f.id, f.tag, f.scope_type, f.scope_id FROM facts f
     WHERE f.id = ?2 AND f.id IN (${FACTS_OF_PERSON})`
  );
  const ofPerson = db.prepare<StoredNote, [number]>(
    `SELECT ${NOTE_COLUMNS}
     WHERE (n.owner_type = 'person' AND n.owner_id = ?1)
       OR (n.owner_type = 'fact' AND n.owner_id IN (${FACTS_OF_PERSON}))
     ORDER BY n.owner_type DESC, n.owner_id, n.sort_order, n.id`
  );
  const noteOf = db.prepare<StoredNote, [number, number]>(
    `SELECT ${NOTE_COLUMNS}
     WHERE n.id = ?2 AND (
       (n.owner_type = 'person' AND n.owner_id = ?1)
       OR (n.owner_type = 'fact' AND n.owner_id IN (${FACTS_OF_PERSON})))`
  );
  const lastOrder = db.prepare<{ last: number | null }, [string, number]>(
    'SELECT MAX(sort_order) AS last FROM notes WHERE owner_type = ? AND owner_id = ?'
  );
  const insert = db.prepare<{ id: number }, [string, number, string, number]>(
    `INSERT INTO notes (owner_type, owner_id, text, sort_order)
     VALUES (?, ?, ?, ?) RETURNING id`
  );
  const update = db.prepare<null, [string, number]>(
    'UPDATE notes SET text = ? WHERE id = ?'
  );
  const updateShared = db.prepare<null, [string, number]>(
    'UPDATE shared_notes SET text = ? WHERE id = ?'
  );
  const pointers = db.prepare<{ id: number }, [number]>(
    'SELECT id FROM notes WHERE shared_note_id = ? LIMIT 1'
  );
  const deleteSharedCitations = db.prepare(
    "DELETE FROM citations WHERE scope_type = 'shared_note' AND scope_id = ?"
  );
  const deleteShared = db.prepare('DELETE FROM shared_notes WHERE id = ?');

  // A shared note with no note that points to it goes, with its Citations.
  function dropUnshared(sharedId: number) {
    if (pointers.get(sharedId) !== null) return;
    deleteSharedCitations.run(sharedId);
    deleteShared.run(sharedId);
  }

  // The record that holds the note.
  function recordOf(
    personId: number,
    fact: { scope_type: 'person' | 'family' | null; scope_id: number | null }
  ) {
    return fact.scope_type === 'family'
      ? { table: 'families' as const, id: fact.scope_id! }
      : { table: 'persons' as const, id: personId };
  }

  function change(
    personId: number,
    what: Omit<Extract<NewChange['what'], { kind: 'note' }>, 'kind'>
  ) {
    changed({ on: { personId }, what: { kind: 'note', ...what } });
  }

  return {
    // The notes of the person, then the notes of their Facts by Fact.
    ofPerson(personId: number): NoteRow[] {
      return ofPerson.all(personId).map(rowOf);
    },

    // Adds a note to the person, or to one of their Facts (`factId`), after
    // its other notes. The result is null when the person or the Fact is not
    // there.
    add(personId: number, factId: number | null, text: string): NoteAnswer {
      if (personExists.get(personId) === null) return null;
      const fact = factId === null ? null : factOf.get(personId, factId);
      if (factId !== null && fact === null) return null;
      const said = text.trim();
      if (said === '') return EMPTY;
      const owner = fact === null ? 'person' : 'fact';
      const ownerId = fact?.id ?? personId;
      return db.transaction(() => {
        const order = (lastOrder.get(owner, ownerId)?.last ?? -1) + 1;
        const { id } = insert.get(owner, ownerId, said, order)!;
        touchRecord(
          db,
          recordOf(personId, fact ?? { scope_type: null, scope_id: null })
        );
        change(personId, {
          did: 'add',
          tag: fact?.tag ?? null,
          was: null,
          now: noteWords(said)
        });
        return { id };
      })();
    },

    // Changes the text of the note. For a shared note, the text changes for
    // all records that point to it. The result is null when the note is not of
    // the person or of one of their Facts.
    edit(personId: number, noteId: number, text: string): NoteAnswer {
      const n = noteOf.get(personId, noteId);
      if (n === null) return null;
      const said = text.trim();
      if (said === '') return EMPTY;
      if (said === n.text.trim() || said === noteEditText(n.text).trim()) {
        return { id: noteId };
      }
      db.transaction(() => {
        if (n.shared_note_id === null) update.run(said, noteId);
        else {
          updateShared.run(said, n.shared_note_id);
          touchRecord(db, { table: 'shared_notes', id: n.shared_note_id });
        }
        touchRecord(db, recordOf(personId, n));
        change(personId, {
          did: 'edit',
          tag: n.tag,
          was: noteWords(n.text),
          now: noteWords(said)
        });
      })();
      return { id: noteId };
    },

    // Deletes the note. A shared note stays while other records point to it.
    // The result is false when the note is not of the person or of one of their
    // Facts.
    remove(personId: number, noteId: number) {
      const n = noteOf.get(personId, noteId);
      if (n === null) return false;
      db.transaction(() => {
        // The Citations of the note go with it.
        deleteNote(db, noteId);
        if (n.shared_note_id !== null) dropUnshared(n.shared_note_id);
        touchRecord(db, recordOf(personId, n));
        change(personId, {
          did: 'delete',
          tag: n.tag,
          was: noteWords(n.text),
          now: null
        });
      })();
      return true;
    }
  };
}

export type Notes = ReturnType<typeof createNotes>;
