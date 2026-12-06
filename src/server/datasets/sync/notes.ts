// The notes of a sync. The notes of each twin person, twin family and paired
// Fact here become the same as the notes there, in the same order. A note is
// the same note when it has the same text. A shared note counts by its text,
// and a new note comes as its own text. A note here that is not there goes. A
// person with no twin keeps their notes, because the people part decides about
// that person. A note change has no Change yet.

import type { Database } from 'bun:sqlite';

import { deleteNote } from '@/server/common/database/records';

import { factTwins } from './facts';
import { readTree } from './read';
import type { Run } from './run';

type NoteOwner = 'person' | 'family' | 'fact';

export interface NoteData {
  id: number;
  owner: NoteOwner;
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

function keyOf(owner: NoteOwner, id: number) {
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

interface OwnerPair {
  owner: NoteOwner;
  there: number;
  here: number;
}

// The owners here of the owners there. A twin family that the pass removed
// is not in it.
function ownersHere(run: Run): OwnerPair[] {
  const families = readTree(run.db).families;
  const twins: Array<[NoteOwner, Map<number, number>]> = [
    ['person', run.twins.persons],
    ['family', run.twins.families],
    ['fact', factTwins(run)]
  ];
  return twins.flatMap(([owner, ids]) =>
    [...ids]
      .filter(([, h]) => owner !== 'family' || families.has(h))
      .map(([there, here]) => ({ owner, there, here }))
  );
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
    add(owner: NoteOwner, ownerId: number, text: string, sort: number) {
      insert.run(owner, ownerId, text, sort);
    },
    order(id: number, sort: number) {
      order.run(sort, id);
    },
    remove(id: number) {
      deleteNote(db, id);
    }
  };
}

// The position of a note in the list there is its sort order here.
export function syncNotes(run: Run, there: NoteData[]) {
  const { report } = run;
  const write = noteWriter(run.db);
  const thereOf = byOwner(there);
  const hereOf = byOwner(readNotes(run.db));
  for (const { owner, there: t, here: h } of ownersHere(run)) {
    const free = [...(hereOf.get(keyOf(owner, h)) ?? [])];
    for (const [sort, n] of (thereOf.get(keyOf(owner, t)) ?? []).entries()) {
      const at = free.findIndex((f) => f.text === n.text);
      if (at < 0) {
        write.add(owner, h, n.text, sort);
        report.notes.added += 1;
        continue;
      }
      const had = free.splice(at, 1)[0]!;
      if (had.sort !== sort) write.order(had.id, sort);
    }
    for (const n of free) write.remove(n.id);
    report.notes.removed += free.length;
  }
}
