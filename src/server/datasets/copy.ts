// Makes a GEDZIP of some people of a dataset, for a new dataset. The module
// copies the dataset to a scratch path. It deletes all other people from the
// copy, as a delete of a person does (records.ts). It removes the data that no
// remaining person holds. Then it exports the copy as any dataset (ADR-0013).
//
// So the new dataset has the data of an export: the people, their families,
// Facts, Citations, sources, Entries and Conversions, and their photos. It has
// no Tags of other people, and no Reminders or Changes.

import type { Database } from 'bun:sqlite';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';

import { openDb } from '@/server/common/database/db';
import {
  deleteCitations,
  deleteFamily,
  deletePersonHeld
} from '@/server/common/database/records';
import { packDataset } from '@/server/export/dataset';
import { createTree } from '@/server/persons/tree';
import { membersOf, together } from '@/shared/tree-cut';
import type { FamilyRow } from '@/shared/types';

function idsOf(db: Database, sql: string) {
  return new Set(
    db
      .query<{ id: number }, []>(sql)
      .all()
      .map((r) => r.id)
  );
}

// The queries for unused records: shared notes with no note that points to
// them, sources with no Citation, Entry or Photo, repositories with no source, and
// media with no link.
const HELD = ['shared_notes', 'sources', 'repositories', 'media'] as const;

type Held = (typeof HELD)[number];

const UNUSED: Record<Held, string> = {
  shared_notes: `SELECT id FROM shared_notes WHERE id NOT IN
    (SELECT shared_note_id FROM notes WHERE shared_note_id IS NOT NULL)`,
  sources: `SELECT id FROM sources WHERE
    id NOT IN (SELECT source_id FROM citations WHERE source_id IS NOT NULL)
    AND id NOT IN (SELECT source_id FROM entries WHERE source_id IS NOT NULL)
    AND id NOT IN (SELECT source_id FROM media WHERE source_id IS NOT NULL)`,
  repositories: `SELECT id FROM repositories WHERE id NOT IN
    (SELECT repository_id FROM source_repositories)`,
  media:
    'SELECT id FROM media WHERE id NOT IN (SELECT media_id FROM media_links)'
};

// Deletes the records that only the deleted people held, with the records that
// those held: the notes of a source, and the Citations of a note or shared
// note. The function repeats until nothing more goes, because a deleted source
// can leave a shared note unused, and the reverse. Records that were unused
// before stay, as an export of the whole dataset would write them. The result
// is true when a record went.
function sweepOnce(db: Database, before: Map<Held, Set<number>>) {
  function gone(record: Held) {
    const was = before.get(record)!;
    return [...idsOf(db, UNUSED[record])].filter((id) => !was.has(id));
  }
  // The media go first, because a Photo can hold a source as its Origin.
  const media = gone('media');
  for (const id of media) db.run('DELETE FROM media WHERE id = ?', [id]);
  const sources = gone('sources');
  for (const id of sources) {
    const notes = db
      .query<{ id: number }, [number]>(
        "SELECT id FROM notes WHERE owner_type = 'source' AND owner_id = ?"
      )
      .all(id);
    for (const n of notes) deleteCitations(db, 'note', n.id);
    db.run("DELETE FROM notes WHERE owner_type = 'source' AND owner_id = ?", [
      id
    ]);
    db.run('DELETE FROM sources WHERE id = ?', [id]);
  }
  const sharedNotes = gone('shared_notes');
  for (const id of sharedNotes) {
    deleteCitations(db, 'shared_note', id);
    db.run('DELETE FROM shared_notes WHERE id = ?', [id]);
  }
  return media.length + sources.length + sharedNotes.length > 0;
}

function sweep(db: Database, before: Map<Held, Set<number>>) {
  while (sweepOnce(db, before));
  for (const id of [...idsOf(db, UNUSED.repositories)]) {
    if (!before.get('repositories')!.has(id)) {
      db.run('DELETE FROM repositories WHERE id = ?', [id]);
    }
  }
}

// Deletes all people except `keep` from the copy, as a delete of a person does.
// A family goes when fewer than two of its members are left (membership.ts).
// The data that only the deleted people held also goes.
function prune(db: Database, keep: ReadonlySet<number>) {
  const ids = [...idsOf(db, 'SELECT id FROM persons')].filter(
    (id) => !keep.has(id)
  );
  const before = new Map(
    HELD.map((record) => [record, idsOf(db, UNUSED[record])])
  );
  db.transaction(() => {
    const touched = new Set<number>();
    for (const f of createTree(db).families()) {
      if (membersOf(f).some((id) => !keep.has(id))) touched.add(f.id);
    }
    for (const id of ids) {
      deletePersonHeld(db, id);
      // This also removes them from families: a parent slot is set to
      // null and a child row is deleted.
      db.run('DELETE FROM persons WHERE id = ?', [id]);
    }
    for (const f of createTree(db).families()) {
      if (touched.has(f.id) && membersOf(f).length < 2) deleteFamily(db, f.id);
    }
    sweep(db, before);
  })();
}

// The copy is at `scratch`, a path with no file, and the function removes it
// after.
export async function packPeople(
  db: Database,
  mediaDir: string,
  personIds: readonly number[],
  scratch: string
) {
  const path = join(scratch, 'copy.sqlite');
  db.run(`VACUUM INTO '${path.replaceAll("'", "''")}'`);
  const copy = openDb(path);
  try {
    prune(copy, new Set(personIds));
    return await packDataset(copy, mediaDir);
  } finally {
    copy.close();
    await rm(scratch, { recursive: true, force: true });
  }
}

// The result is null when they can.
export function copyRefused(
  tree: { persons: () => Array<{ id: number }>; families: () => FamilyRow[] },
  personIds: readonly number[]
) {
  const there = new Set(tree.persons().map((p) => p.id));
  if (personIds.length === 0) return 'No one to copy.';
  if (personIds.some((id) => !there.has(id))) return 'No such person.';
  if (!together(tree.families(), [...personIds])) {
    return "They aren't one tree: someone would be cut off from the rest.";
  }
  return null;
}
