// Finds the Roles in a baptism Entry (ADR-0026) when its Citations do not give
// them. These Citations come from references with no read ROLE, or from before
// the app asked for Roles. The tree gives the Roles. It uses the same rule as
// the Entry pane uses for a placed reference. The child is a person with a
// parent in the Entry. The child is not the parent of another person in the
// Entry. Thus a grandparent who is a godparent does not become the child or a
// parent. The husband and the wife of the family of the child are its father
// and mother. A child can be in more than one family. Then the family with a
// parent in the Entry counts. The function sets only a Citation without a
// GEDCOM Role.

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

// The function gives the first family of the person with a parent in the
// Entry.
function familyIn(families: Parents[], inEntry: ReadonlySet<number>) {
  return families.find((f) =>
    both(f).some((p) => p !== null && inEntry.has(p))
  );
}

// The function finds the child of the baptism and its family in the Entry.
// `familiesOf` gives the families in which a person is a child.
function childOf(cited: Cited[], familiesOf: (personId: number) => Parents[]) {
  const inEntry = new Set(cited.map((c) => c.personId));
  const named = cited.find((c) => c.role === 'CHIL');
  if (named !== undefined) {
    const family = familyIn(familiesOf(named.personId), inEntry);
    return family === undefined ? undefined : { child: named, family };
  }
  const parents = new Set(
    cited.flatMap(({ personId }) => familiesOf(personId).flatMap(both))
  );
  for (const c of cited) {
    if (!unplaced(c.role) || parents.has(c.personId)) continue;
    const family = familyIn(familiesOf(c.personId), inEntry);
    if (family !== undefined) return { child: c, family };
  }
  return undefined;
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
  const families = db.query<Parents, [number]>(
    `SELECT f.husband_id AS FATH, f.wife_id AS MOTH
     FROM family_children fc JOIN families f ON f.id = fc.family_id
     WHERE fc.person_id = ? ORDER BY f.id`
  );
  const setRole = db.prepare('UPDATE citations SET role = ? WHERE id = ?');
  for (const { id } of baptisms) {
    const cited = citedIn.all(id);
    const found = childOf(cited, (personId) => families.all(personId));
    if (found === undefined) continue;
    const { child, family } = found;
    const placed: Array<[Cited, string]> = [[child, 'CHIL']];
    for (const role of ['FATH', 'MOTH'] as const) {
      const parent = cited.find((c) => c.personId === family[role]);
      if (parent !== undefined) placed.push([parent, role]);
    }
    for (const [c, role] of placed) {
      if (unplaced(c.role)) setRole.run(role, c.id);
    }
  }
}
