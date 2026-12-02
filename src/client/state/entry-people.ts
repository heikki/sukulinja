// The people that an Entry names, from the tree (ADR-0026, ADR-0033). It gives
// the start people of a new or placed entry, and their Roles when its Event
// changes. It also gives the parents of a baptism from the tree. The state of
// the Entry pane uses it. The Scan viewer only shows its result.

import type { InEntry } from '@/client/dataset-api';
import { eventRoles } from '@/common/entry-events';
import type { EntryEvent } from '@/common/entry-events';
import type { TreeOf } from '@/common/entry-tree';
import { otherSpouseOf } from '@/common/families';

import type { People } from './chart';

// The people and families of the tree, with only the data that naming needs.
export type FamilyIndices = Pick<
  People,
  'persons' | 'parentFamByPerson' | 'spouseFamsByPerson'
>;

// No people, as before the tree loads.
export const NO_PEOPLE: FamilyIndices = {
  persons: new Map(),
  parentFamByPerson: new Map(),
  spouseFamsByPerson: new Map()
};

// The father and mother of the person in the tree, as a baptism names them.
export function parentsOf(personId: number, ix: FamilyIndices): InEntry[] {
  const family = ix.parentFamByPerson.get(personId);
  if (family === undefined) return [];
  const parents: InEntry[] = [];
  if (family.husband_id !== null) {
    parents.push({ personId: family.husband_id, role: 'FATH' });
  }
  if (family.wife_id !== null) {
    parents.push({ personId: family.wife_id, role: 'MOTH' });
  }
  return parents;
}

// The tree in the form that the rule for differences between an Entry and the
// tree reads (common/entry-tree).
export function treeOf(ix: FamilyIndices): TreeOf {
  return {
    couple: (a, b) =>
      (ix.spouseFamsByPerson.get(a) ?? []).some(
        (f) => otherSpouseOf(f, a) === b
      ),
    parents: (child) => {
      const family = ix.parentFamByPerson.get(child);
      return {
        FATH: family?.husband_id ?? null,
        MOTH: family?.wife_id ?? null
      };
    }
  };
}

// The Role of the person in a marriage by their sex, when the sex is known.
function spouseRole(sex: string | null) {
  if (sex === 'M') return 'HUSB';
  return sex === 'F' ? 'WIFE' : null;
}

// The people of an entry of the Event, from the person (ADR-0026). In a
// baptism, the person is the child and their parents are father and mother. In
// a marriage, the person is groom or bride by their sex. Else the entry names
// only the person.
function startingFrom(
  event: EntryEvent | null,
  personId: number,
  ix: FamilyIndices
): InEntry[] {
  if (event === 'CHR') {
    return [{ personId, role: 'CHIL' }, ...parentsOf(personId, ix)];
  }
  const sex = ix.persons.get(personId)?.sex ?? null;
  return [{ personId, role: event === 'MARR' ? spouseRole(sex) : null }];
}

// The people of the entry of a Church-book reference after its Box is placed:
// all people that cite its record. In a baptism, a person with a parent that
// also cites the record is the child. Those parents are the father and mother,
// as the tree says. Else the people get places as for a new Event choice
// (withEvent). The parents from the tree that are in `citing` are left out, as
// for a new entry.
export function placingPeople(
  event: EntryEvent | null,
  citers: number[],
  ix: FamilyIndices,
  citing: Set<number>
): InEntry[] {
  const named = citers.map((personId) => ({ personId, role: null }));
  if (event === null) return named;
  // A person with a citing parent who is not the parent of another citing
  // person. So a grandparent who is a godparent does not change the child.
  const parents = new Set(
    citers.flatMap((id) => parentsOf(id, ix)).map((p) => p.personId)
  );
  const child = citers.find(
    (id) =>
      !parents.has(id) &&
      parentsOf(id, ix).some((p) => citers.includes(p.personId))
  );
  if (event === 'CHR' && child !== undefined) {
    const placed: InEntry[] = [
      { personId: child, role: 'CHIL' },
      ...parentsOf(child, ix).filter((p) => citers.includes(p.personId))
    ];
    const others = named.filter(
      (p) => !placed.some((q) => q.personId === p.personId)
    );
    return [...placed, ...others];
  }
  return withEvent(named, event, ix).filter(
    (p) => citers.includes(p.personId) || !citing.has(p.personId)
  );
}

// The start people of a new entry of the Event, from the Selected person
// (startingFrom). The people in `citing` are left out.
export function startingPeople(
  event: EntryEvent | null,
  selectedId: number | null,
  ix: FamilyIndices,
  citing: Set<number>
): InEntry[] {
  if (selectedId === null || !ix.persons.has(selectedId)) return [];
  return startingFrom(event, selectedId, ix).filter(
    (p) => !citing.has(p.personId)
  );
}

// The people of the entry after a new Event choice (ADR-0033). A person with a
// Role of the new Event keeps it. With no Roles, everyone keeps their place
// with no Role. A person with no Role gets a fitting Role. In a baptism, the
// only named person becomes the child, with their parents from the tree. In a
// marriage, the person becomes groom or bride by their sex, when that Role is
// free.
export function withEvent(
  named: InEntry[],
  event: EntryEvent,
  ix: FamilyIndices
): InEntry[] {
  const roles = eventRoles(event).map((r) => r.role);
  if (roles.length === 0) return named.map((p) => ({ ...p, role: null }));
  const kept = named.map((p) => ({
    ...p,
    role: p.role !== null && roles.includes(p.role) ? p.role : null
  }));
  if (event === 'CHR') {
    const [only, ...more] = kept;
    return only?.role === null && more.length === 0
      ? startingFrom(event, only.personId, ix)
      : kept;
  }
  return kept.map((p) => {
    if (p.role !== null) return p;
    const role = spouseRole(ix.persons.get(p.personId)?.sex ?? null);
    const free = role !== null && !kept.some((o) => o.role === role);
    return free ? { ...p, role } : p;
  });
}

// The row of a parent in the Entry pane of a baptism (ADR-0026). It has the
// father or mother of the child in the tree, and tells if the entry names them.
// A named parent that is not the parent in the tree also shows. `personId` is
// null when the tree has no parent, so a person can make one.
export interface ParentRow {
  role: 'FATH' | 'MOTH';
  personId: number | null;
  named: boolean;
}

export function parentRows(named: InEntry[], ix: FamilyIndices): ParentRow[] {
  const child = named.find((p) => p.role === 'CHIL');
  const tree = child === undefined ? [] : parentsOf(child.personId, ix);
  return (['FATH', 'MOTH'] as const).map((role) => {
    const inEntry = named.find((p) => p.role === role);
    const theirs = tree.find((p) => p.role === role);
    const personId = inEntry?.personId ?? theirs?.personId ?? null;
    return { role, personId, named: inEntry !== undefined };
  });
}

// The people of the entry after a new child choice. The parents of the child in
// the tree replace the earlier parents. A new child with no parents in the tree
// keeps the earlier parents.
export function withChild(
  named: InEntry[],
  childId: number,
  ix: FamilyIndices
): InEntry[] {
  const parents =
    childId < 0
      ? named.filter((p) => p.role === 'FATH' || p.role === 'MOTH')
      : parentsOf(childId, ix);
  const placed = new Set([childId, ...parents.map((p) => p.personId)]);
  const others = named.filter(
    (p) =>
      !placed.has(p.personId) &&
      p.role !== 'CHIL' &&
      p.role !== 'FATH' &&
      p.role !== 'MOTH'
  );
  return [{ personId: childId, role: 'CHIL' }, ...others, ...parents];
}
