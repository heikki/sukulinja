// Who can fill a Role of the pending Entry (ADR-0026, ADR-0033). The Entry pane
// asks this before it opens its person pick.

import type { InEntry } from '@/client/common/data/dataset-api';
import type { FamilyIndices } from '@/client/common/state/people/tree';
import { eventRoles } from '@/shared/entries/events';
import type { EntryEvent, Sex } from '@/shared/types';

import { parentsOf } from './people';

// A new person for the Role, made with the Entry (ADR-0033): their relation in
// it ("father"), and their sex. The Role gives the sex of a parent. The form
// asks for the sex of a child (null).
export interface NewOne {
  label: string;
  sex: Sex | null;
}

// The choices for a Role:
//
// - `label`: the name of the Role, or Person in a Book with no Roles.
// - `people`: the possible people from the tree, by id. It is null when any
//   person is possible. Then the pick offers the family of the Selected person
//   and the search.
// - `newOne`: the new person for the Role, or null when the Role makes none.
export interface RoleChoice {
  label: string;
  people: number[] | null;
  newOne: NewOne | null;
}

const NEW_ONES: Partial<Record<string, Partial<Record<string, NewOne>>>> = {
  CHR: {
    CHIL: { label: 'child', sex: null },
    FATH: { label: 'father', sex: 'M' },
    MOTH: { label: 'mother', sex: 'F' }
  },
  MARR: {
    HUSB: { label: 'groom', sex: 'M' },
    WIFE: { label: 'bride', sex: 'F' }
  }
};

// After the child or a parent of a baptism is named, the tree gives the
// possible people: the father or mother of the child in the tree, or the
// children of the named parents. No other person is possible from a search.
// The result is null for other Events, or when nobody that it depends on is
// named yet.
function fromTree(
  event: EntryEvent | null,
  role: string | null,
  named: InEntry[],
  ix: FamilyIndices
): number[] | null {
  if (event !== 'CHR' || role === null) return null;
  if (role === 'FATH' || role === 'MOTH') {
    const child = named.find((p) => p.role === 'CHIL');
    if (child === undefined) return null;
    return parentsOf(child.personId, ix)
      .filter((p) => p.role === role)
      .map((p) => p.personId);
  }
  if (role !== 'CHIL') return null;
  const parents = named.filter((p) => p.role === 'FATH' || p.role === 'MOTH');
  const [first] = parents;
  if (first === undefined) return null;
  const ids = parents.map((p) => p.personId);
  const families = (ix.spouseFamsByPerson.get(first.personId) ?? []).filter(
    (f) => ids.every((id) => f.husband_id === id || f.wife_id === id)
  );
  return families.flatMap((f) => f.child_ids);
}

// The people in `left` cannot be named, so they are not in the result.
export function roleChoice(
  entry: { event: EntryEvent | null; people: InEntry[] },
  role: string | null,
  ix: FamilyIndices,
  left: ReadonlySet<number>
): RoleChoice {
  const { event, people } = entry;
  const found = eventRoles(event).find((r) => r.role === role);
  const tree = fromTree(event, role, people, ix);
  return {
    label: found === undefined ? 'Person' : found.label,
    people: tree?.filter((id) => !left.has(id)) ?? null,
    newOne: NEW_ONES[event ?? '']?.[role ?? ''] ?? null
  };
}
