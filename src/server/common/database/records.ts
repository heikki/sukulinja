// Helpers for every change to the records of the tree. They set the `CHAN` of a
// record to now. They also remove the data that a record holds with it.
// `scope_type` or `owner_type` name the holders, with no foreign key. So only
// this module removes them.

import type { Database } from 'bun:sqlite';

const MONTHS = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');

function two(n: number) {
  return String(n).padStart(2, '0');
}

// The current time as the GEDCOM CHAN writes it: "11 NOV 2026" and "21:51:02".
function changeStamp(now = new Date()) {
  return {
    date: `${now.getDate()} ${MONTHS[now.getMonth()]} ${now.getFullYear()}`,
    time: `${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())}`
  };
}

export function touchRecord(
  db: Database,
  record: { table: 'persons' | 'families' | 'shared_notes'; id: number },
  now = new Date()
) {
  const { date, time } = changeStamp(now);
  db.run(
    `UPDATE ${record.table} SET change_date = ?, change_time = ? WHERE id = ?`,
    [date, time, record.id]
  );
}

// The coordinates are on the row of the Fact.
export function deletePlaceHeld(db: Database, owner: { fact: number }) {
  db.run("DELETE FROM notes WHERE owner_type = 'place' AND owner_id = ?", [
    owner.fact
  ]);
}

// Removes the notes, media links (with their notes), place notes and address of
// a Fact. Its Citations belong to its owner. Their support of the Fact goes
// with the row of the Fact (ADR-0022).
export function deleteHeld(db: Database, owner: { fact: number }) {
  const id = owner.fact;
  deletePlaceHeld(db, owner);
  db.run(
    `DELETE FROM notes WHERE owner_type = 'media_link' AND owner_id IN
       (SELECT id FROM media_links WHERE scope_type = 'fact' AND scope_id = ?)`,
    [id]
  );
  db.run("DELETE FROM media_links WHERE scope_type = 'fact' AND scope_id = ?", [
    id
  ]);
  db.run("DELETE FROM notes WHERE owner_type = 'fact' AND owner_id = ?", [id]);
  db.run("DELETE FROM addresses WHERE owner_type = 'fact' AND owner_id = ?", [
    id
  ]);
}

type Holder =
  'person' | 'family' | 'fact' | 'name' | 'citation' | 'note' | 'shared_note';

function deleteNotes(db: Database, owner: string, id: number) {
  db.run(
    `DELETE FROM citations WHERE scope_type = 'note' AND scope_id IN
       (SELECT id FROM notes WHERE owner_type = ? AND owner_id = ?)`,
    [owner, id]
  );
  db.run('DELETE FROM notes WHERE owner_type = ? AND owner_id = ?', [
    owner,
    id
  ]);
}

// Deletes one note with the Citations on it.
export function deleteNote(db: Database, id: number) {
  db.run("DELETE FROM citations WHERE scope_type = 'note' AND scope_id = ?", [
    id
  ]);
  db.run('DELETE FROM notes WHERE id = ?', [id]);
}

function deleteMediaLinks(db: Database, scope: Holder, id: number) {
  db.run(
    `DELETE FROM notes WHERE owner_type = 'media_link' AND owner_id IN
       (SELECT id FROM media_links WHERE scope_type = ? AND scope_id = ?)`,
    [scope, id]
  );
  db.run('DELETE FROM media_links WHERE scope_type = ? AND scope_id = ?', [
    scope,
    id
  ]);
}

// Deletes one Citation with its notes and media links. Its Entry stays.
export function deleteCitation(db: Database, id: number) {
  deleteNotes(db, 'citation', id);
  deleteMediaLinks(db, 'citation', id);
  db.run('DELETE FROM citations WHERE id = ?', [id]);
}

export function deleteCitations(db: Database, scope: Holder, id: number) {
  const ids = db
    .query<{ id: number }, [string, number]>(
      'SELECT id FROM citations WHERE scope_type = ? AND scope_id = ?'
    )
    .all(scope, id);
  for (const c of ids) deleteCitation(db, c.id);
  dropUncitedEntries(db);
}

// Deletes a source with its notes. Its Citations and Entries keep no source.
export function deleteSource(db: Database, id: number) {
  deleteNotes(db, 'source', id);
  db.run('DELETE FROM sources WHERE id = ?', [id]);
}

function deleteFacts(db: Database, scope: 'person' | 'family', id: number) {
  const ids = db
    .query<{ id: number }, [string, number]>(
      'SELECT id FROM facts WHERE scope_type = ? AND scope_id = ?'
    )
    .all(scope, id);
  for (const f of ids) {
    deleteHeld(db, { fact: f.id });
    deleteCitations(db, 'fact', f.id);
  }
  db.run('DELETE FROM facts WHERE scope_type = ? AND scope_id = ?', [
    scope,
    id
  ]);
}

// Removes the data of a person: their names (with the data of each), Facts,
// Citations, notes and media links, with their Tags. The caller handles their
// places in families and decides the result for the families.
export function deletePersonHeld(db: Database, id: number) {
  const names = db
    .query<{ id: number }, [number]>('SELECT id FROM names WHERE person_id = ?')
    .all(id);
  for (const n of names) {
    deleteCitations(db, 'name', n.id);
    deleteNotes(db, 'name', n.id);
  }
  db.run('DELETE FROM names WHERE person_id = ?', [id]);
  deleteFacts(db, 'person', id);
  deleteCitations(db, 'person', id);
  deleteMediaLinks(db, 'person', id);
  deleteNotes(db, 'person', id);
  const associations = db
    .query<{ id: number }, [number]>(
      'SELECT id FROM associations WHERE person_id = ?1 OR associate_id = ?1'
    )
    .all(id);
  for (const a of associations) deleteNotes(db, 'association', a.id);
  db.run('DELETE FROM associations WHERE person_id = ?1 OR associate_id = ?1', [
    id
  ]);
}

// The members stay.
export function deleteFamily(db: Database, id: number) {
  deleteFacts(db, 'family', id);
  deleteCitations(db, 'family', id);
  deleteMediaLinks(db, 'family', id);
  deleteNotes(db, 'family', id);
  db.run('DELETE FROM family_children WHERE family_id = ?', [id]);
  db.run('DELETE FROM families WHERE id = ?', [id]);
}

// Removes the Entries that no Citation cites any more, except the Entries in
// `keep`. Thus the removal of the last Citation of an Entry removes the Entry.
// The result is the number of removed Entries.
export function dropUncitedEntries(
  db: Database,
  keep: ReadonlySet<number> = new Set()
) {
  const uncited = db
    .query<{ id: number }, []>(
      `SELECT id FROM entries WHERE id NOT IN
         (SELECT entry_id FROM citations WHERE entry_id IS NOT NULL)`
    )
    .all()
    .filter((e) => !keep.has(e.id));
  for (const e of uncited) db.run('DELETE FROM entries WHERE id = ?', [e.id]);
  return uncited.length;
}

// The person leaves the family as a spouse, so their Citations stop the support
// of its Facts.
export function leaveFamilySupport(
  db: Database,
  personId: number,
  familyId: number
) {
  db.run(
    `DELETE FROM fact_citations
     WHERE citation_id IN (SELECT id FROM citations
         WHERE scope_type = 'person' AND scope_id = ?1)
       AND fact_id IN (SELECT id FROM facts
         WHERE scope_type = 'family' AND scope_id = ?2)`,
    [personId, familyId]
  );
}
