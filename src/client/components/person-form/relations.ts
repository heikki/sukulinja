import type { Relation, Sex } from '@/common/types';

import type { FamilyIndices } from '../person-panel/family';
import { formatName } from '../tree-view/renderer';

// The possible relations of a new person, in the order of the card menu.
const RELATIONS: Relation[] = [
  'father',
  'mother',
  'spouse',
  'child',
  'sibling'
];

// The name of each relation in the menu and the form.
export const RELATION_LABELS: Record<Relation, string> = {
  father: 'Father',
  mother: 'Mother',
  spouse: 'Spouse',
  child: 'Child',
  sibling: 'Sibling'
};

// A possible family for a child: a family of the person as a spouse, named by
// the other parent.
export interface ChildFamily {
  familyId: number;
  label: string;
}

// The possible relations of a new relative of the person. A father or a mother
// is possible while they have fewer than two parents and none of that sex. A
// spouse, child or sibling is always possible.
export function addableRelations(personId: number, ix: FamilyIndices) {
  const parents = ix.parentFamByPerson.get(personId);
  const known = [parents?.husband_id, parents?.wife_id].flatMap((id) => {
    const p = id === null || id === undefined ? undefined : ix.persons.get(id);
    return p === undefined ? [] : [p];
  });
  const full =
    parents !== undefined &&
    [parents.husband_id, parents.wife_id].every((id) => id !== null);
  return RELATIONS.filter((r) => {
    if (r !== 'father' && r !== 'mother') return true;
    const sex = r === 'father' ? 'M' : 'F';
    return !full && !known.some((p) => p.sex === sex);
  });
}

// The start sex of a new relative. A father is male and a mother is female. A
// spouse is probably the opposite of the person. All others start as male until
// a change.
export function startingSex(relation: Relation, personSex: string | null): Sex {
  if (relation === 'father') return 'M';
  if (relation === 'mother') return 'F';
  if (relation === 'spouse' && personSex === 'M') return 'F';
  return 'M';
}

// The possible families of a child of the person, when there is a choice: each
// family of the person as a spouse, named by the other parent. It is empty for
// one or no family, because then the server knows the family of the child.
export function childFamilies(
  personId: number,
  ix: FamilyIndices
): ChildFamily[] {
  const families = ix.spouseFamsByPerson.get(personId) ?? [];
  if (families.length < 2) return [];
  return families.map((f) => {
    const otherId = f.husband_id === personId ? f.wife_id : f.husband_id;
    const other = otherId === null ? undefined : ix.persons.get(otherId);
    return {
      familyId: f.id,
      label:
        other === undefined
          ? 'with no other parent'
          : `with ${formatName(other)}`
    };
  });
}

// The data of the relative form for a new relative of the person, at `at`: its
// heading, the start sex, the possible families of a child, and everyone. The
// intended person can be one of them.
export function relativeFormProps(
  personId: number,
  relation: Relation,
  ix: FamilyIndices
) {
  const person = ix.persons.get(personId);
  const name = person === undefined ? '' : formatName(person);
  return {
    heading: `${RELATION_LABELS[relation]} of ${name}`,
    sex: startingSex(relation, person?.sex ?? null),
    families: relation === 'child' ? childFamilies(personId, ix) : []
  };
}
