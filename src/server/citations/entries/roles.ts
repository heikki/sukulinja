// Finds the Roles in a baptism Entry (ADR-0026) when its Citations do not give
// them. These Citations come from references with no read ROLE, or from before
// the app asked for Roles. The tree gives the Roles. A person with a parent in
// the Entry is its child. The husband and the wife of the family of the child
// are its father and mother. A Citation with a baptism Role keeps it. A
// Citation that the tree does not place stays without a Role.

import type { Database } from 'bun:sqlite';

const UNPLACED = `c.entry_id = $entry AND c.scope_type = 'person'
  AND (c.role IS NULL OR c.role NOT IN ('CHIL', 'FATH', 'MOTH'))`;

// Another person that cites the Entry.
const IN_ENTRY = `SELECT o.scope_id FROM citations o
  WHERE o.entry_id = $entry AND o.scope_type = 'person' AND o.id <> c.id`;

export function placeEntryRoles(db: Database) {
  const baptisms = db
    .query<{ id: number }, []>("SELECT id FROM entries WHERE event = 'CHR'")
    .all();
  const child = db.prepare(
    `UPDATE citations AS c SET role = 'CHIL' WHERE ${UNPLACED}
       AND EXISTS (SELECT 1 FROM family_children fc
         JOIN families f ON f.id = fc.family_id
         WHERE fc.person_id = c.scope_id
           AND (f.husband_id IN (${IN_ENTRY}) OR f.wife_id IN (${IN_ENTRY})))`
  );
  function parent(column: string, role: string) {
    return db.prepare(
      `UPDATE citations AS c SET role = '${role}' WHERE ${UNPLACED}
         AND EXISTS (SELECT 1 FROM families f
           JOIN family_children fc ON fc.family_id = f.id
           WHERE f.${column} = c.scope_id AND fc.person_id IN (${IN_ENTRY}))`
    );
  }
  const father = parent('husband_id', 'FATH');
  const mother = parent('wife_id', 'MOTH');
  for (const { id } of baptisms) {
    for (const step of [child, father, mother]) step.run({ $entry: id });
  }
}
