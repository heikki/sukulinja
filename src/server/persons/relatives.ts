// Puts a relative of a person in place, because a person edits the tree in the
// app (ADR-0021). The relative is a new person, or a linked person from the
// tree. They go into the family of the relation. When there is no such family,
// the module makes it. So no person gets no place in the tree. Each action is a
// Change on the relative, and sets the CHAN of the changed records to now.

import type { Database } from 'bun:sqlite';

import type { NewChange } from '@/server/changes/changes';
import { touchRecord } from '@/server/common/database/records';
import type { NewRelative, Relation, RelativeWho } from '@/shared/types';

import { joinAsChild } from './membership';
import { plainName, refusedName } from './names';
import { createRecords } from './records';

type RelativeAnswer = { id: number } | { rejected: string } | null;

interface FamilyRecord {
  id: number;
  husband_id: number | null;
  wife_id: number | null;
}

// The relative goes into a family of the person, in a parent place or as a
// child. Or the relative goes into a new family, and the Plan gives the role of
// the person in it.
type Plan =
  | { into: number; as: 'husband' | 'wife' | 'child' }
  | {
      husband: 'relative' | 'person' | null;
      wife: 'relative' | 'person' | null;
      children: Array<'relative' | 'person'>;
    };

type Placed = Plan | { rejected: string };

interface Person {
  id: number;
  sex: string | null;
}

function rejected(words: string) {
  return { rejected: words };
}

export function createRelatives(
  db: Database,
  changed: (change: NewChange) => void
) {
  const records = createRecords(db);
  const personOf = db.prepare<Person, [number]>(
    'SELECT id, sex FROM persons WHERE id = ?'
  );
  const nameOf = db.prepare<{ full_text: string }, [number]>(
    'SELECT full_text FROM names WHERE person_id = ? ORDER BY sort_order LIMIT 1'
  );
  // When there are many, it is the last.
  const parentFamilyOf = db.prepare<FamilyRecord, [number]>(
    `SELECT f.id, f.husband_id, f.wife_id FROM families f
     JOIN family_children fc ON fc.family_id = f.id
     WHERE fc.person_id = ? ORDER BY f.id DESC LIMIT 1`
  );
  const spouseFamiliesOf = db.prepare<FamilyRecord, [number]>(
    `SELECT id, husband_id, wife_id FROM families
     WHERE husband_id = ?1 OR wife_id = ?1 ORDER BY id`
  );
  // The result is null for a family with no children.
  const childrenOf = db.prepare<{ person_id: number }, [number]>(
    'SELECT person_id FROM family_children WHERE family_id = ? LIMIT 1'
  );
  const childIn = db.prepare<{ person_id: number }, [number, number]>(
    'SELECT person_id FROM family_children WHERE family_id = ? AND person_id = ?'
  );
  const familyOf = db.prepare<FamilyRecord, [number]>(
    'SELECT id, husband_id, wife_id FROM families WHERE id = ?'
  );
  const setParent = {
    husband: db.prepare<null, [number, number]>(
      'UPDATE families SET husband_id = ? WHERE id = ?'
    ),
    wife: db.prepare<null, [number, number]>(
      'UPDATE families SET wife_id = ? WHERE id = ?'
    )
  };
  function addChild(familyId: number, personId: number) {
    joinAsChild(db, familyId, personId);
  }

  // The first parent of a family is its husband, and the second is its wife,
  // whatever their sex. GEDCOM 7 allows two of the same sex. A father takes the
  // husband place when it is free, and a mother takes the wife place. Else the
  // parent takes the free place. The result is null when both are taken.
  function parentSlot(f: FamilyRecord, relation: 'father' | 'mother') {
    const preferred = relation === 'father' ? 'husband' : 'wife';
    const other = relation === 'father' ? 'wife' : 'husband';
    if (f[`${preferred}_id`] === null) return preferred;
    if (f[`${other}_id`] === null) return other;
    return null;
  }

  // A parent goes into the free place of the family of the parents of the
  // person. Else the parent goes into a new family with only them.
  function asParent(person: Person, relation: 'father' | 'mother'): Placed {
    const parents = parentFamilyOf.get(person.id);
    if (parents === null) {
      return relation === 'mother'
        ? { husband: null, wife: 'relative', children: ['person'] }
        : { husband: 'relative', wife: null, children: ['person'] };
    }
    const slot = parentSlot(parents, relation);
    if (slot === null) return rejected('They have two parents already.');
    return { into: parents.id, as: slot };
  }

  // A spouse takes the free parent place of a family with children where the
  // person is the only parent. So the children are their children too. The
  // family is the chosen one, or else the one such family. Else, or on request,
  // the spouse starts a new family with the person, with a woman in the wife
  // place.
  function asSpouse(person: Person, familyId: number | null | 'new'): Placed {
    const families = spouseFamiliesOf.all(person.id);
    const open = families.filter(
      (f) =>
        (f.husband_id === null || f.wife_id === null) &&
        childrenOf.get(f.id) !== null
    );
    const into =
      typeof familyId === 'number'
        ? families.find((f) => f.id === familyId)
        : familyId === null && open.length === 1
          ? open[0]
          : null;
    if (into === null) {
      return person.sex === 'F'
        ? { husband: 'relative', wife: 'person', children: [] }
        : { husband: 'person', wife: 'relative', children: [] };
    }
    if (into === undefined) {
      return rejected("They aren't a parent in that family.");
    }
    if (into.husband_id === null) return { into: into.id, as: 'husband' };
    if (into.wife_id === null) return { into: into.id, as: 'wife' };
    return rejected('That family has two parents already.');
  }

  // A sibling goes into the family of the parents of the person, or into a new
  // family with no parents.
  function asSibling(person: Person): Placed {
    const parents = parentFamilyOf.get(person.id);
    return parents === null
      ? { husband: null, wife: null, children: ['person', 'relative'] }
      : { into: parents.id, as: 'child' };
  }

  // A child goes into the chosen family, or into the one family of the person.
  // Else, or on request, the child goes into a new family with only the person.
  function asChild(person: Person, familyId: number | null | 'new'): Placed {
    const alone: Placed =
      person.sex === 'F'
        ? { husband: null, wife: 'person', children: ['relative'] }
        : { husband: 'person', wife: null, children: ['relative'] };
    if (familyId === 'new') return alone;
    const families = spouseFamiliesOf.all(person.id);
    if (familyId !== null) {
      return families.some((f) => f.id === familyId)
        ? { into: familyId, as: 'child' }
        : rejected("They aren't a parent in that family.");
    }
    if (families.length > 1) {
      return rejected('Say which of their families the child is in.');
    }
    if (families.length === 1) return { into: families[0]!.id, as: 'child' };
    return alone;
  }

  function plan(person: Person, relative: NewRelative): Placed {
    switch (relative.relation) {
      case 'father':
      case 'mother':
        return asParent(person, relative.relation);
      case 'spouse':
        return asSpouse(person, relative.familyId);
      case 'sibling':
        return asSibling(person);
      case 'child':
        return asChild(person, relative.familyId);
    }
  }

  function apply(p: Plan, personId: number, relativeId: number) {
    if ('into' in p) {
      if (p.as === 'child') addChild(p.into, relativeId);
      else setParent[p.as].run(relativeId, p.into);
      return p.into;
    }
    function idOf(who: 'relative' | 'person') {
      return who === 'relative' ? relativeId : personId;
    }
    const familyId = records.family(
      p.husband === null ? null : idOf(p.husband),
      p.wife === null ? null : idOf(p.wife)
    );
    for (const child of p.children) addChild(familyId, idOf(child));
    return familyId;
  }

  // The result is null when the relative can take a parent place in the
  // family. No parent goes there twice, and no child of the family becomes a
  // parent in it.
  function refusedParent(familyId: number, relativeId: number) {
    const parents = familyOf.get(familyId)!;
    if (parents.husband_id === relativeId || parents.wife_id === relativeId) {
      return rejected('They are a parent there already.');
    }
    return childIn.get(familyId, relativeId) === null
      ? null
      : rejected('They are a child there already.');
  }

  // The result is null when they can. A child or sibling cannot have other
  // parents. No person goes into a place where they already are.
  function refusedLink(
    person: Person,
    relativeId: number,
    relation: Relation,
    p: Plan
  ) {
    if ('into' in p && p.as !== 'child') {
      const refused = refusedParent(p.into, relativeId);
      if (refused !== null) return refused;
    }
    const goesAsChild =
      'into' in p ? p.as === 'child' : p.children.includes('relative');
    if (goesAsChild && parentFamilyOf.get(relativeId) !== null) {
      return rejected('They are a child in another family already.');
    }
    const spouses = spouseFamiliesOf.all(person.id);
    const married = spouses.some(
      (f) => f.husband_id === relativeId || f.wife_id === relativeId
    );
    return relation === 'spouse' && married
      ? rejected('They are spouses already.')
      : null;
  }

  function placing(
    person: Person,
    relative: NewRelative,
    linked: Person | undefined
  ): Placed {
    const { who } = relative;
    if (linked?.id === person.id) {
      return rejected("They can't be their own relative.");
    }
    const refusedNew = 'personId' in who ? null : refusedName(who);
    if (refusedNew !== null) return refusedNew;
    const placed = plan(person, relative);
    if ('rejected' in placed || linked === undefined) return placed;
    return refusedLink(person, linked.id, relative.relation, placed) ?? placed;
  }

  function idOfWho(who: RelativeWho) {
    if ('personId' in who) return who.personId;
    return records.person(
      { given: who.given.trim(), surname: who.surname.trim() },
      who.sex
    );
  }

  return {
    // The function makes a new person when necessary. The result is null when
    // the person or the relative to link does not exist.
    add(personId: number, relative: NewRelative): RelativeAnswer {
      const person = personOf.get(personId);
      const { who } = relative;
      const linked = 'personId' in who ? personOf.get(who.personId) : undefined;
      if (person === null || linked === null) return null;
      const placed = placing(person, relative, linked);
      if ('rejected' in placed) return placed;
      const of = plainName(nameOf.get(personId)?.full_text ?? '');
      return db.transaction(() => {
        const relativeId = idOfWho(who);
        const familyId = apply(placed, personId, relativeId);
        touchRecord(db, { table: 'families', id: familyId });
        touchRecord(db, { table: 'persons', id: personId });
        touchRecord(db, { table: 'persons', id: relativeId });
        changed({
          on: { personId: relativeId },
          what: {
            kind: 'person',
            did: 'personId' in who ? 'link' : 'add',
            relation: relative.relation,
            of
          }
        });
        return { id: relativeId };
      })();
    }
  };
}

export type Relatives = ReturnType<typeof createRelatives>;
