// The children of a family in birth order: by their birth date, or their
// baptism date when there is no birth. Else they keep the order of their add.
// Only a new child, or a child with a changed date, moves. So an imported order
// stays until then.

import type { Database } from 'bun:sqlite';

import { dateOrder } from '@/common/dates';

// The facts with a date that tells the birth. The first fact with a date
// counts.
export const BIRTH_TAGS = ['BIRT', 'CHR', 'BAPM'];

interface Child {
  person_id: number;
  date: string | null;
}

// The birth of the child, as dateOrder gives it. The result is null when it is
// not known.
function bornOf(child: Child) {
  return child.date === null ? null : dateOrder(child.date);
}

// The children with `id` moved: before the first sibling with a later birth, or
// last when the birth is not known.
function placed(children: Child[], id: number) {
  const child = children.find((c) => c.person_id === id);
  if (child === undefined) return children;
  const others = children.filter((c) => c !== child);
  const born = bornOf(child);
  const at =
    born === null
      ? -1
      : others.findIndex((c) => {
          const b = bornOf(c);
          return b !== null && b > born;
        });
  if (at === -1) return [...others, child];
  return [...others.slice(0, at), child, ...others.slice(at)];
}

export function createChildOrder(db: Database) {
  const tags = BIRTH_TAGS.map((t) => `'${t}'`).join(', ');
  // The children of a family in their order, with the birth date of each. When
  // there is no birth, the date is the baptism.
  const childrenOf = db.prepare<Child, [number]>(
    `SELECT fc.person_id, (
       SELECT f.date_text FROM facts f
       WHERE f.scope_type = 'person' AND f.scope_id = fc.person_id
         AND f.tag IN (${tags}) AND f.date_text IS NOT NULL
       ORDER BY CASE f.tag WHEN 'BIRT' THEN 0 ELSE 1 END, f.sort_order
       LIMIT 1
     ) AS date
     FROM family_children fc WHERE fc.family_id = ?
     ORDER BY fc.sort_order`
  );
  const familiesOf = db.prepare<{ family_id: number }, [number]>(
    'SELECT family_id FROM family_children WHERE person_id = ?'
  );
  const setOrder = db.prepare<null, [number, number, number]>(
    'UPDATE family_children SET sort_order = ? WHERE family_id = ? AND person_id = ?'
  );

  function place(familyId: number, personId: number) {
    const children = placed(childrenOf.all(familyId), personId);
    children.forEach((c, i) => {
      setOrder.run(i, familyId, c.person_id);
    });
  }

  return {
    // Puts the child in their place among the children of the family.
    place,
    // Puts the person in their place in each family where they are a child,
    // after their birth date becomes known, changes or goes.
    placeEverywhere(personId: number) {
      for (const f of familiesOf.all(personId)) place(f.family_id, personId);
    }
  };
}
