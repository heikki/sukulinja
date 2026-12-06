// The notes of a sync. The notes of each twin person, twin family and paired
// Fact here become the same as the notes there. A note is the same note when
// it has the same text. A shared note counts by its text, and a new note comes
// as its own text. A note here that is not there goes. A person with no twin
// keeps their notes, because the people part decides about that person.

import type { Database } from 'bun:sqlite';

import { deleteNote } from '@/server/common/database/records';

import { factTwins } from './run';
import type { Run } from './run';

type Owner = 'person' | 'family' | 'fact';

export interface NoteData {
  id: number;
  owner: Owner;
  ownerId: number;
  text: string;
  sort: number;
}

// The notes of people, families and Facts, in their order.
export function readNotes(db: Database): NoteData[] {
  return db
    .query<NoteData, []>(
      `SELECT n.id, n.owner_type AS owner, n.owner_id AS ownerId,
         COALESCE(n.text, s.text) AS text, n.sort_order AS sort
       FROM notes n LEFT JOIN shared_notes s ON s.id = n.shared_note_id
       WHERE n.owner_type IN ('person', 'family', 'fact')
       ORDER BY n.sort_order, n.id`
    )
    .all();
}

function keyOf(owner: Owner, id: number) {
  return `${owner}:${id}`;
}

function byOwner(notes: NoteData[]) {
  const owners = new Map<string, NoteData[]>();
  for (const n of notes) {
    const key = keyOf(n.owner, n.ownerId);
    owners.set(key, [...(owners.get(key) ?? []), n]);
  }
  return owners;
}

// The owner here of each owner there, by its key.
function ownersHere(run: Run) {
  const owners = new Map<string, number>();
  const twins: Array<[Owner, Map<number, number>]> = [
    ['person', run.twins.persons],
    ['family', run.twins.families],
    ['fact', factTwins(run)]
  ];
  for (const [owner, ids] of twins) {
    for (const [t, h] of ids) owners.set(keyOf(owner, t), h);
  }
  return owners;
}

function noteWriter(db: Database) {
  const insert = db.prepare<null, [string, number, string, number]>(
    `INSERT INTO notes (owner_type, owner_id, text, sort_order)
     VALUES (?, ?, ?, ?)`
  );
  const order = db.prepare<null, [number, number]>(
    'UPDATE notes SET sort_order = ? WHERE id = ?'
  );
  return {
    add(owner: Owner, ownerId: number, n: NoteData) {
      insert.run(owner, ownerId, n.text, n.sort);
    },
    order(id: number, sort: number) {
      order.run(sort, id);
    },
    remove(id: number) {
      deleteNote(db, id);
    }
  };
}

export function syncNotes(run: Run, there: NoteData[]) {
  const { report } = run;
  const write = noteWriter(run.db);
  const owners = ownersHere(run);
  const thereOf = byOwner(there);
  const hereOf = byOwner(readNotes(run.db));
  for (const [key, ownerId] of owners) {
    const owner = key.split(':')[0] as Owner;
    const free = [...(hereOf.get(keyOf(owner, ownerId)) ?? [])];
    for (const n of thereOf.get(key) ?? []) {
      const at = free.findIndex((f) => f.text === n.text);
      if (at < 0) {
        write.add(owner, ownerId, n);
        report.notes.added += 1;
        continue;
      }
      const had = free.splice(at, 1)[0]!;
      if (had.sort !== n.sort) write.order(had.id, n.sort);
    }
    for (const n of free) write.remove(n.id);
    report.notes.removed += free.length;
  }
}
