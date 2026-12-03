// The owner of an Entry (ADR-0037): the person or people of its Facts. This is
// the child of a baptism, the groom and the bride of a marriage, or the one
// person of a burial or a household line. An Entry with no kind has no owner.
//
// This is the only place of the rule. The lock of a saved Entry, the lines of
// the Entry pane and the support of a Citation all use it.

import type { EntryEvent, InEntry } from '@/common/types';

export interface Named {
  event: EntryEvent | null;
  people: InEntry[];
}

// The Roles of the owner, each with the person in it. A Role that nobody is in
// has no person. There are no Roles for an Entry with no kind. There are also
// none for a burial or a household line from before the rule that allows more
// names.
export function ownerRoles({ event, people }: Named) {
  function inRole(role: string) {
    return { role, personId: people.find((p) => p.role === role)?.personId };
  }
  if (event === 'CHR') return [inRole('CHIL')];
  if (event === 'MARR') return [inRole('HUSB'), inRole('WIFE')];
  const [only, ...more] = people;
  return event === null || more.length > 0
    ? []
    : [{ role: null, personId: only?.personId }];
}

// The people of the owner: one person, or the groom and the bride of a
// marriage. The result is null when the Entry has no owner Roles, or when
// nobody is in one of them.
export function entryOwner(named: Named): number[] | null {
  const roles = ownerRoles(named);
  const people = roles.flatMap((r) =>
    r.personId === undefined ? [] : [r.personId]
  );
  return roles.length === 0 || people.length < roles.length ? null : people;
}
