// Brings the people there with a connection to a twin, family by family, until
// no family brings more. A new person comes with their Facts, and keeps the
// UID from there. A twin with other parents here moves to the parents that
// they have there. The Change of a new person names a relative here.

import { touchRecord } from '@/server/common/database/records';
import { joinAsChild } from '@/server/persons/membership';
import type { Relation } from '@/shared/types';

import type { FamilyData } from './read';
import { nameOf, sexOf } from './run';
import type { Run } from './run';

interface Members {
  husband: number | null;
  wife: number | null;
  children: number[];
}

type Slot = 'husband' | 'wife';

function familyState(run: Run) {
  const { here, there, twins, report } = run;
  // The members of each family here, as the sync changes them.
  const members = new Map<number, Members>(
    [...here.families.values()].map((f) => [
      f.id,
      { husband: f.husband, wife: f.wife, children: [...f.children] }
    ])
  );
  // The family where each person here is a child.
  const childOf = new Map<number, number>();
  for (const f of here.families.values()) {
    for (const c of f.children) childOf.set(c, f.id);
  }
  const names = new Map<number, string>();
  for (const p of here.persons.values()) names.set(p.id, nameOf(p));

  function newPerson(t: number, relation: Relation, of: number | undefined) {
    const p = there.persons.get(t)!;
    const id = run.records.person(
      { given: (p.given ?? '').trim(), surname: (p.surname ?? '').trim() },
      sexOf(p, null),
      p.uid ?? crypto.randomUUID()
    );
    for (const f of p.facts) {
      run.facts.add({ scope: 'person', id, personId: id }, f, true);
    }
    twins.persons.set(t, id);
    names.set(id, nameOf(p));
    report.added.push(nameOf(p));
    told(id, 'add', relation, of);
    return id;
  }

  // The Change on a new person, or on a twin in a new place in a family. `of`
  // is the relative here.
  function told(
    id: number,
    did: 'add' | 'link',
    relation: Relation,
    of: number | undefined
  ) {
    run.changed({
      on: { personId: id },
      what: {
        kind: 'person',
        did,
        relation,
        of: of === undefined ? '' : names.get(of)!
      }
    });
  }

  return { members, childOf, names, newPerson, told };
}

export function bringPeople(run: Run) {
  const { there, twins, report } = run;
  const state = familyState(run);
  const { members, childOf, names, newPerson, told } = state;

  function relationOf(g: Members, slot: Slot): Relation {
    if ((slot === 'husband' ? g.wife : g.husband) !== null) return 'spouse';
    return slot === 'husband' ? 'father' : 'mother';
  }

  // The result is true when the parent there has the place here already, or
  // when another person has it.
  function parentPlaced(t: number, current: Members, slot: Slot) {
    const h = twins.persons.get(t);
    if (h !== undefined && (current.husband === h || current.wife === h)) {
      return true;
    }
    if (current[slot] === null) return false;
    const who = h === undefined ? nameOf(there.persons.get(t)!) : names.get(h);
    report.skipped.push(`${who!}: the family here has another ${slot}.`);
    return true;
  }

  // The parent there takes the same place here, when it is free.
  function bringParent(f: FamilyData, g: number, slot: Slot) {
    const t = f[slot];
    const current = members.get(g)!;
    if (t === null || parentPlaced(t, current, slot)) return false;
    const h = twins.persons.get(t);
    const anchor =
      (slot === 'husband' ? current.wife : current.husband) ??
      current.children[0];
    if (h === undefined && anchor === undefined) return false;
    const relation = relationOf(current, slot);
    const id = h ?? newPerson(t, relation, anchor);
    if (h !== undefined) {
      told(h, 'link', relation, anchor);
      report.links += 1;
    }
    run.db.run(`UPDATE families SET ${slot}_id = ? WHERE id = ?`, [id, g]);
    touchRecord(run.db, { table: 'families', id: g });
    current[slot] = id;
    return true;
  }

  // A twin that joins as a child gets a Change. A new person has one already.
  function join(g: number, id: number, twin: boolean, of: number | undefined) {
    joinAsChild(run.db, g, id);
    if (!twin) return;
    told(
      id,
      'link',
      members.get(g)!.husband === null && members.get(g)!.wife === null
        ? 'sibling'
        : 'child',
      of
    );
    report.links += 1;
  }

  // A twin who is a child in two families there stays where they are.
  function moveChild(t: number, h: number, g: number) {
    const from = childOf.get(h)!;
    const back = [...twins.families].find(([, x]) => x === from)?.[0];
    if (back !== undefined && there.families.get(back)!.children.includes(t)) {
      return false;
    }
    const moved = run.moving.move(h, from, { familyId: g });
    if (moved === null || 'rejected' in moved) {
      const why = moved?.rejected ?? 'no such family';
      report.skipped.push(`${names.get(h)!}: ${why}`);
      return false;
    }
    const old = members.get(from)!;
    old.children = old.children.filter((c) => c !== h);
    childOf.set(h, g);
    report.links += 1;
    return true;
  }

  // The result is false when the twin stays where they are.
  function twinComes(t: number, h: number, g: number) {
    if (members.get(g)!.children.includes(h)) return false;
    return !childOf.has(h) || moveChild(t, h, g);
  }

  function bringChild(t: number, g: number) {
    const current = members.get(g)!;
    const h = twins.persons.get(t);
    if (h !== undefined && !twinComes(t, h, g)) return false;
    const parent = current.husband ?? current.wife;
    const anchor = parent ?? current.children[0];
    if (h === undefined && anchor === undefined) return false;
    const id = h ?? newPerson(t, parent === null ? 'sibling' : 'child', anchor);
    if (childOf.get(id) !== g) join(g, id, h !== undefined, anchor);
    touchRecord(run.db, { table: 'families', id: g });
    current.children.push(id);
    childOf.set(id, g);
    return true;
  }

  function twin(t: number | null) {
    return t === null ? null : (twins.persons.get(t) ?? null);
  }

  // A new family needs a twin parent, or a twin child with no parents here.
  function newFamily(f: FamilyData) {
    const husband = twin(f.husband);
    const wife = twin(f.wife);
    const orphan = f.children.some((t) => {
      const h = twin(t);
      return h !== null && !childOf.has(h);
    });
    if (husband === null && wife === null && !orphan) return null;
    const g = run.records.family(husband, wife, f.uid ?? crypto.randomUUID());
    members.set(g, { husband, wife, children: [] });
    twins.families.set(f.id, g);
    report.families += 1;
    return g;
  }

  function fill(f: FamilyData, g: number) {
    let more = bringParent(f, g, 'husband');
    more = bringParent(f, g, 'wife') || more;
    for (const c of f.children) more = bringChild(c, g) || more;
    return more;
  }

  // The Facts of a new family come with it.
  function bringNew(f: FamilyData) {
    const g = newFamily(f);
    if (g === null) return false;
    fill(f, g);
    const current = members.get(g)!;
    const personId = current.husband ?? current.wife;
    if (personId === null) return true;
    for (const fact of f.facts) {
      run.facts.add({ scope: 'family', id: g, personId }, fact, true);
    }
    return true;
  }

  for (let more = true; more;) {
    more = false;
    for (const f of there.families.values()) {
      const g = twins.families.get(f.id);
      const brought = g === undefined ? bringNew(f) : fill(f, g);
      more = brought || more;
    }
  }
}
