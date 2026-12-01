// Whom the Scan viewer's picker offers for a Role of the pending Entry,
// by the tree, and what it calls them.

import type { InEntry } from '@/client/dataset-api';
import { parentsOf } from '@/client/state/entry-people';
import type { FamilyIndices } from '@/client/state/entry-people';
import { eventRoles } from '@/common/entry-events';
import type { EntryEvent } from '@/common/entry-events';
import type { Sex } from '@/common/types';

import { choiceOf, familyChoices } from '../person-search/choices';
import type { PersonChoice } from '../person-search/choices';

// What a person is chosen as in a new entry of the Event: their Role's
// label, or "Person" in one with none.
export function rolePickLabel(event: EntryEvent | null, role: string | null) {
  const found = eventRoles(event).find((r) => r.role === role);
  return found === undefined ? 'Person' : found.label;
}

// Whom a baptism's Role may name once its child or a parent is named
// (ADR-0026): the tree says who they are. The child's father or mother in
// the tree, or the named parents' children; and no one else, by search,
// but someone new. Null when it isn't a baptism's or no one it hangs on
// is named yet: then anyone.
export interface RoleChoices {
  choices: PersonChoice[];
}

// Someone new the Role can name, made with the Entry (ADR-0033): who
// they are in it ("father"), and their sex, a parent's by the Role, a
// child's asked (null).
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

// Whom the Role can name anew: a baptism's child or parent, a marriage's
// groom or bride; null for any other.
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
  // The families with each named parent in it.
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

// What the picker offers for the Role of the pending entry: whom the tree
// says (roleChoices), or the Selected person's family and the search; and
// someone new where the Role can name them. Those in `left` are left out.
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
