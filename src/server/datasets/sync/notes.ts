// The notes of a sync. The notes of each twin person, twin family and paired
// Fact here become the same as the notes there, in the same order. A note is
// the same note when it has the same text. A shared note counts by its text,
// and a new note comes as its own text. A note here that is not there goes. A
// person with no twin keeps their notes, because the people part decides about
// that person. Each new or removed note is a Change on its person.

import type { Database } from 'bun:sqlite';

import { deleteNote } from '@/server/common/database/records';
import { noteWords } from '@/shared/notes';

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
  // The shared note that it points to, or null.
  shared: number | null;
}

// The notes of people, families and Facts, in their order.
export function readNotes(db: Database): NoteData[] {
  return db
    .query<NoteData, []>(
      `SELECT n.id, n.owner_type AS owner, n.owner_id AS ownerId,
         COALESCE(n.text, s.text) AS text, n.sort_order AS sort,
         n.shared_note_id AS shared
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

// The person whose Changes tell about a note of the owner, and the tag of its
// Fact. A note of a family, or of a family Fact, is on a spouse.
function personOf(db: Database) {
  const fact = db.prepare<
    { tag: string; scope: 'person' | 'family'; scopeId: number },
    [number]
  >(
    'SELECT tag, scope_type AS scope, scope_id AS scopeId FROM facts WHERE id = ?'
  );
  const spouse = db.prepare<{ id: number | null }, [number]>(
    'SELECT COALESCE(husband_id, wife_id) AS id FROM families WHERE id = ?'
  );
  return (owner: NoteOwner, id: number) => {
    if (owner === 'person') return { personId: id, tag: null };
    if (owner === 'family') {
      return { personId: spouse.get(id)?.id ?? null, tag: null };
    }
    const f = fact.get(id);
    if (f === null) return { personId: null, tag: null };
    const personId =
      f.scope === 'person' ? f.scopeId : (spouse.get(f.scopeId)?.id ?? null);
    return { personId, tag: f.tag };
  };
}

// Each write is a Change on the person, as a note by hand is.
function noteWriter(run: Run) {
  const { db } = run;
  const insert = db.prepare<null, [string, number, string, number]>(
    `INSERT INTO notes (owner_type, owner_id, text, sort_order)
     VALUES (?, ?, ?, ?)`
  );
  const order = db.prepare<null, [number, number]>(
    'UPDATE notes SET sort_order = ? WHERE id = ?'
  );
  const pointers = db.prepare<{ id: number }, [number]>(
    'SELECT id FROM notes WHERE shared_note_id = ? LIMIT 1'
  );
  const of = personOf(db);
  function told(
    owner: NoteOwner,
    ownerId: number,
    text: string,
    added: boolean
  ) {
    const { personId, tag } = of(owner, ownerId);
    if (personId === null) return;
    const words = noteWords(text);
    run.changed({
      on: { personId },
      what: {
        kind: 'note',
        did: added ? 'add' : 'delete',
        tag,
        was: added ? null : words,
        now: added ? words : null
      }
    });
  }
  return {
    add(owner: NoteOwner, ownerId: number, text: string, sort: number) {
      insert.run(owner, ownerId, text, sort);
      told(owner, ownerId, text, true);
    },
    order(id: number, sort: number) {
      order.run(sort, id);
    },
    // A shared note with no other pointer goes too.
    remove(n: NoteData) {
      told(n.owner, n.ownerId, n.text, false);
      deleteNote(db, n.id);
      if (n.shared === null || pointers.get(n.shared) !== null) return;
      db.run(
        "DELETE FROM citations WHERE scope_type = 'shared_note' AND scope_id = ?",
        [n.shared]
      );
      db.run('DELETE FROM shared_notes WHERE id = ?', [n.shared]);
    }
  };
}

// The position of a note in the list there is its sort order here.
export function syncNotes(run: Run, there: NoteData[]) {
  const { report } = run;
  const write = noteWriter(run);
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
    for (const n of free) write.remove(n);
    report.notes.removed += free.length;
  }
}
