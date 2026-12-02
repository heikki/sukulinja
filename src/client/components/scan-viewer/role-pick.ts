// The people that the picker of the Scan viewer offers for a Role of the
// pending Entry, from the tree, and their labels.

import type { InEntry } from '@/client/dataset-api';
import { parentsOf } from '@/client/state/entry-people';
import type { FamilyIndices } from '@/client/state/entry-people';
import { eventRoles } from '@/common/entry-events';
import type { EntryEvent } from '@/common/entry-events';
import type { Sex } from '@/common/types';

import { choiceOf, familyChoices } from '../person-search/choices';
import type { PersonChoice } from '../person-search/choices';

// The label of a person in a new entry of the Event: the label of their Role,
// or "Person" in an entry with no Roles.
export function rolePickLabel(event: EntryEvent | null, role: string | null) {
  const found = eventRoles(event).find((r) => r.role === role);
  return found === undefined ? 'Person' : found.label;
}

// The possible people for a Role of a baptism after the child or a parent is
// named (ADR-0026). The tree gives them: the father or mother of the child in
// the tree, or the children of the named parents. No other person is possible
// from a search, but a new person is. The result is null for other Events, or
// when nobody that it depends on is named yet. Then any person is possible.
export interface RoleChoices {
  choices: PersonChoice[];
}

// A new person for the Role, made with the Entry (ADR-0033): their relation in
// it ("father"), and their sex. The Role gives the sex of a parent. The form
// asks for the sex of a child (null).
export interface NewOne {
  label: string;
  sex: Sex | null;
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

// The new person that the Role can name: the child or a parent of a baptism, or
// the groom or bride of a marriage. The result is null for all other Roles.
export function newOneFor(event: EntryEvent | null, role: string | null) {
  return NEW_ONES[event ?? '']?.[role ?? ''] ?? null;
}

export function roleChoices(
  event: EntryEvent | null,
  role: string | null,
  named: InEntry[],
  ix: FamilyIndices
): RoleChoices | null {
  if (event !== 'CHR' || role === null) return null;
  if (role === 'FATH' || role === 'MOTH') {
    const child = named.find((p) => p.role === 'CHIL');
    if (child === undefined) return null;
    const theirs = parentsOf(child.personId, ix).filter((p) => p.role === role);
    return {
      choices: theirs.flatMap(({ personId }) => {
        const p = ix.persons.get(personId);
        return p === undefined ? [] : [choiceOf(p, null)];
      })
    };
  }
  if (role !== 'CHIL') return null;
  const parents = named.filter((p) => p.role === 'FATH' || p.role === 'MOTH');
  const [first] = parents;
  if (first === undefined) return null;
  const ids = parents.map((p) => p.personId);
  // The families that hold each named parent.
  const families = (ix.spouseFamsByPerson.get(first.personId) ?? []).filter(
    (f) => ids.every((id) => f.husband_id === id || f.wife_id === id)
  );
  const children = families.flatMap((f) => f.child_ids);
  return {
    choices: children.flatMap((id) => {
      const p = ix.persons.get(id);
      return p === undefined ? [] : [choiceOf(p, null)];
    })
  };
}

// The items of the picker for the Role of the pending entry: the people from
// the tree (roleChoices), or the family of the Selected person and the search.
// It also offers a new person when the Role allows it. The people in `left` are
// not included.
export function pickFor(
  entry: { event: EntryEvent | null; role: string | null; named: InEntry[] },
  ix: FamilyIndices,
  selected: number | null,
  left: Set<number>
) {
  const newOne = newOneFor(entry.event, entry.role);
  const tree = roleChoices(entry.event, entry.role, entry.named, ix);
  if (tree !== null) {
    return {
      choices: tree.choices.filter((c) => !left.has(c.personId)),
      newOne,
      search: false
    };
  }
  return {
    choices: selected === null ? [] : familyChoices(selected, ix, left),
    newOne,
    search: true
  };
}
