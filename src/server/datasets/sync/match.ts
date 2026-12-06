// Finds the twin here of each person and family there. A twin is the same
// person or family in the other dataset. Two datasets from one export give
// each person the same UID (ADR-0013). A person added by hand in each dataset
// has a different UID in each. So the match also pairs people by their
// families: a person in the family of a twin is a twin when only one person
// there has a similar name and birth year.

import { folded } from '@/server/common/text';
import { BIRTH_TAGS } from '@/server/persons/child-order';
import { yearOf } from '@/server/persons/tree';

import { familiesOf } from './read';
import type { FamilyData, PersonData, TreeData } from './read';

// The maximum difference in years between the births of one person in the two
// datasets.
const NEAR_YEARS = 2;

export interface Twins {
  // The person here of each person there.
  persons: Map<number, number>;
  // The family here of each family there.
  families: Map<number, number>;
}

function foldedName(s: string | null) {
  return folded(s ?? '').trim();
}

function firstGiven(p: PersonData) {
  return foldedName(p.given).split(/\s+/u)[0] ?? '';
}

function bornIn(p: PersonData) {
  const birth = p.facts.find(
    (f) => BIRTH_TAGS.includes(f.tag) && yearOf(f.date_text) !== null
  );
  return birth === undefined ? null : yearOf(birth.date_text);
}

// Two people are similar when all of these agree:
//
// - the first given name, or its short form;
// - the surname, or its short form, or one has none;
// - the sex, or one is not known;
// - the births, at most NEAR_YEARS apart, or one is not known.
//
// A person with no given name is similar to no one.
export function similar(a: PersonData, b: PersonData) {
  if (!sameGiven(firstGiven(a), firstGiven(b))) return false;
  return (
    sameSurname(foldedName(a.surname), foldedName(b.surname)) &&
    agrees(knownSex(a), knownSex(b), null) &&
    nearYears(bornIn(a), bornIn(b))
  );
}

// The same first given name, or a short and a long form of it ("Jalmar",
// "Jalmari"). A form has 4 letters at least.
function sameGiven(a: string, b: string) {
  if (a.length < 4 || b.length < 4) return a !== '' && a === b;
  return a.startsWith(b) || b.startsWith(a);
}

// One surname starts with the other, or one is not known. Old records write
// the same surname in a short and a long form ("Myryläin", "Myryläinen").
function sameSurname(a: string, b: string) {
  return a.startsWith(b) || b.startsWith(a);
}

// The two values are the same, or one of them is not known.
function agrees<T>(a: T, b: T, unknown: T) {
  return a === unknown || b === unknown || a === b;
}

function knownSex(p: PersonData) {
  return p.sex === 'M' || p.sex === 'F' ? p.sex : null;
}

function nearYears(a: number | null, b: number | null) {
  return a === null || b === null || Math.abs(a - b) <= NEAR_YEARS;
}

type Role = 'parent' | 'child';

function parents(f: FamilyData) {
  return [f.husband, f.wife].filter((id) => id !== null);
}

function membersOf(f: FamilyData): Array<{ id: number; role: Role }> {
  return [
    ...parents(f).map((id) => ({ id, role: 'parent' as const })),
    ...f.children.map((id) => ({ id, role: 'child' as const }))
  ];
}

function roleIn(f: FamilyData, id: number): Role | null {
  if (f.husband === id || f.wife === id) return 'parent';
  return f.children.includes(id) ? 'child' : null;
}

export function matchTwins(there: TreeData, here: TreeData): Twins {
  const persons = new Map<number, number>();
  const families = new Map<number, number>();
  // The persons and families here that have a twin there.
  const takenPersons = new Set<number>();
  const takenFamilies = new Set<number>();
  function pairPerson(t: number, h: number) {
    persons.set(t, h);
    takenPersons.add(h);
  }
  function pairFamily(t: number, h: number) {
    families.set(t, h);
    takenFamilies.add(h);
  }

  function byUid<T extends { id: number; uid: string | null }>(
    a: Iterable<T>,
    b: Iterable<T>,
    pair: (t: number, h: number) => void
  ) {
    const ids = new Map<string, number>();
    for (const x of b) if (x.uid !== null) ids.set(x.uid, x.id);
    for (const x of a) {
      const id = x.uid === null ? undefined : ids.get(x.uid);
      if (id !== undefined) pair(x.id, id);
    }
  }
  byUid(there.persons.values(), here.persons.values(), pairPerson);
  byUid(there.families.values(), here.families.values(), pairFamily);

  const hereFamilies = familiesOf(here);
  const thereFamilies = familiesOf(there);

  // The person here who is the only free person in `pool` similar to the person
  // there, when the person there is also the only one in `from` similar to that
  // person here.
  function onlyMatch(t: number, from: number[], pool: number[]) {
    const p = there.persons.get(t)!;
    const free = pool.filter((h) => !takenPersons.has(h));
    const found = free.filter((h) => similar(p, here.persons.get(h)!));
    const best = found.length > 1 ? bestSupported(t, found) : found[0];
    if (best === undefined) return null;
    const q = here.persons.get(best)!;
    const rivals = from.filter(
      (o) => !persons.has(o) && similar(there.persons.get(o)!, q)
    );
    return rivals.length === 1 ? q.id : null;
  }

  // The number of free relatives of the person here that are similar to a free
  // relative of the person there.
  function support(t: number, h: number) {
    const near = relativesOf(there, thereFamilies, t)
      .filter((r) => !persons.has(r))
      .map((r) => there.persons.get(r)!);
    return relativesOf(here, hereFamilies, h)
      .filter((r) => !takenPersons.has(r))
      .filter((r) => near.some((n) => similar(n, here.persons.get(r)!))).length;
  }

  // Of several similar people here, the one whose free relatives fit the
  // person there best, when only one has the most. A double entry of a person
  // here usually has no family.
  function bestSupported(t: number, found: number[]) {
    const scored = found.map((h) => ({ h, n: support(t, h) }));
    const most = Math.max(...scored.map((x) => x.n));
    const top = scored.filter((x) => x.n === most);
    return most > 0 && top.length === 1 ? top[0]!.h : undefined;
  }

  // Pairs the free members of two twin families by role.
  function pairMembers(f: FamilyData, g: FamilyData) {
    let paired = false;
    for (const role of ['parent', 'child'] as const) {
      const from = membersOf(f)
        .filter((m) => m.role === role)
        .map((m) => m.id);
      const pool = membersOf(g)
        .filter((m) => m.role === role)
        .map((m) => m.id);
      for (const t of from) {
        if (persons.has(t)) continue;
        const h = onlyMatch(t, from, pool);
        if (h !== null) {
          pairPerson(t, h);
          paired = true;
        }
      }
    }
    return paired;
  }

  // A family here fits a family there when each twin parent there is a parent
  // here, each twin here is in the family there, and each free parent there is
  // similar to a free parent here.
  function fits(f: FamilyData, g: FamilyData) {
    for (const t of parents(f)) {
      const h = persons.get(t);
      if (h !== undefined && roleIn(g, h) !== 'parent') return false;
    }
    const back = new Map([...persons].map(([t, h]) => [h, t]));
    for (const m of membersOf(g)) {
      const t = back.get(m.id);
      if (t !== undefined && roleIn(f, t) === null) return false;
    }
    const freeHere = parents(g).filter((h) => !takenPersons.has(h));
    return parents(f)
      .filter((t) => !persons.has(t))
      .every((t) =>
        freeHere.some((h) =>
          similar(there.persons.get(t)!, here.persons.get(h)!)
        )
      );
  }

  // The family here for a family there with a twin in it.
  function familyFor(f: FamilyData) {
    const options = new Set<number>();
    for (const m of membersOf(f)) {
      const h = persons.get(m.id);
      if (h === undefined) continue;
      const near =
        m.role === 'parent'
          ? hereFamilies.asParent(h)
          : hereFamilies.asChild(h);
      for (const id of near) if (!takenFamilies.has(id)) options.add(id);
    }
    const fitting = [...options].filter((id) =>
      fits(f, here.families.get(id)!)
    );
    return fitting.length === 1 ? fitting[0]! : null;
  }

  function pairInFamilies() {
    let changed = false;
    for (const f of there.families.values()) {
      let g = families.get(f.id);
      if (g === undefined) {
        const found = familyFor(f);
        if (found === null) continue;
        pairFamily(f.id, found);
        g = found;
        changed = true;
      }
      if (pairMembers(f, here.families.get(g)!)) changed = true;
    }
    return changed;
  }

  // A free person there pairs with a free relative of the twin of one of their
  // relatives. For example, a child here can be in another family of the
  // father than there. All such relatives must agree on one person here.
  function pairByRelatives() {
    let changed = false;
    for (const t of there.persons.keys()) {
      if (persons.has(t)) continue;
      const found = new Set<number>();
      for (const r of relativesOf(there, thereFamilies, t)) {
        const rh = persons.get(r);
        if (rh === undefined) continue;
        const from = relativesOf(there, thereFamilies, r);
        const h = onlyMatch(t, from, relativesOf(here, hereFamilies, rh));
        if (h !== null) found.add(h);
      }
      if (found.size !== 1) continue;
      pairPerson(t, [...found][0]!);
      changed = true;
    }
    return changed;
  }

  while (pairInFamilies() || pairByRelatives());
  return { persons, families };
}

// The parents, spouses, children and siblings of the person.
function relativesOf(
  tree: TreeData,
  near: ReturnType<typeof familiesOf>,
  id: number
) {
  const ids = new Set<number>();
  for (const f of [...near.asChild(id), ...near.asParent(id)]) {
    for (const m of membersOf(tree.families.get(f)!)) ids.add(m.id);
  }
  ids.delete(id);
  return [...ids];
}
