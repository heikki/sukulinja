// Finds the Roles in a baptism Entry (ADR-0026) when its Citations do not give
// them. These Citations come from references with no read ROLE, or from before
// the app asked for Roles. The tree gives the Roles, by the same rule as the
// Entry pane uses for a placed reference. The child is a person with a parent
// in the Entry, who is not the parent of another person in the Entry. Thus a
// grandparent who is a godparent does not become the child or a parent. The
// husband and the wife of the family of the child are its father and mother.
// The function sets only a Citation without a GEDCOM Role.

import type { Database } from 'bun:sqlite';

interface Cited {
  id: number;
  personId: number;
  role: string | null;
}

interface Parents {
  FATH: number | null;
  MOTH: number | null;
}

function both({ FATH, MOTH }: Parents) {
  return [FATH, MOTH];
}

// A ROLE of MyHeritage is a record id, for example "10509:5001-:ab". A GEDCOM
// Role is one word in capitals.
function unplaced(role: string | null) {
  return role === null || !/^[A-Z]+$/.test(role);
}

function childOf(cited: Cited[], parentsOf: (personId: number) => Parents) {
  const named = cited.find((c) => c.role === 'CHIL');
  if (named !== undefined) return named;
  const inEntry = new Set(cited.map((c) => c.personId));
  const parents = new Set(
    cited.flatMap(({ personId }) => both(parentsOf(personId)))
  );
  return cited.find(
    ({ personId, role }) =>
      unplaced(role) &&
      !parents.has(personId) &&
      both(parentsOf(personId)).some((p) => p !== null && inEntry.has(p))
  );
}

// With `entryIds`, the function looks only at those Entries. A Conversion uses
// this, so that it does not change the Entries of other records (ADR-0038).
export function placeEntryRoles(db: Database, entryIds?: readonly number[]) {
  const only =
    entryIds === undefined
      ? ''
      : ` AND id IN (${entryIds.map(Number).join(', ')})`;
  const baptisms = db
    .query<{ id: number }, []>(
      `SELECT id FROM entries WHERE event = 'CHR'${only}`
    )
    .all();
  const citedIn = db.query<Cited, [number]>(
    `SELECT id, scope_id AS personId, role FROM citations
     WHERE entry_id = ? AND scope_type = 'person' ORDER BY id`
  );
  const family = db.query<Parents, [number]>(
    `SELECT f.husband_id AS FATH, f.wife_id AS MOTH
     FROM family_children fc JOIN families f ON f.id = fc.family_id
     WHERE fc.person_id = ?`
  );
  const setRole = db.prepare('UPDATE citations SET role = ? WHERE id = ?');
  function parentsOf(personId: number): Parents {
    return family.get(personId) ?? { FATH: null, MOTH: null };
  }
  for (const { id } of baptisms) {
    const cited = citedIn.all(id);
    const child = childOf(cited, parentsOf);
    if (child === undefined) continue;
    const parents = parentsOf(child.personId);
    const placed: Array<[Cited, string]> = [[child, 'CHIL']];
    for (const role of ['FATH', 'MOTH'] as const) {
      const parent = cited.find((c) => c.personId === parents[role]);
      if (parent !== undefined) placed.push([parent, role]);
    }
    for (const [c, role] of placed) {
      if (unplaced(c.role)) setRole.run(role, c.id);
    }
  }
}
