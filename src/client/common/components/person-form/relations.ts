import { formatName } from '@/client/common/data/person-labels';
import type { FamilyIndices } from '@/client/common/state';
import type { FamilyRow, Relation, Sex } from '@/shared/types';

const RELATIONS: Relation[] = [
  'father',
  'mother',
  'spouse',
  'child',
  'sibling'
];

export const RELATION_LABELS: Record<Relation, string> = {
  father: 'Father',
  mother: 'Mother',
  spouse: 'Spouse',
  child: 'Child',
  sibling: 'Sibling'
};

// A family that the form offers for a new child or spouse. The value 'new'
// gives a new family.
export interface FamilyChoice {
  familyId: number | 'new';
  label: string;
  // The surname of the father in the family, for a new child.
  surname: string;
}

const NAMED_CHILDREN = 3;

// The surname of the father among the parents: the first parent with the sex
// M. It is empty when no parent is a known man.
function fatherSurname(
  parentIds: Array<number | null | undefined>,
  ix: FamilyIndices
) {
  const father = parentIds
    .map((id) =>
      id === null || id === undefined ? undefined : ix.persons.get(id)
    )
    .find((p) => p?.sex === 'M');
  return father?.surname ?? '';
}

// A new child or sibling starts with the surname of their father. For a child,
// the parents are the person and the other parent in `family`. With no family,
// the person is the only parent. For a sibling, the parents are those of the
// person. Other relatives start with no surname.
export function startingSurname(
  personId: number,
  relation: Relation,
  ix: FamilyIndices,
  family: FamilyRow | undefined
) {
  if (relation === 'sibling') {
    const parents = ix.parentFamByPerson.get(personId);
    return fatherSurname([parents?.husband_id, parents?.wife_id], ix);
  }
  if (relation !== 'child') return '';
  return fatherSurname([personId, family?.husband_id, family?.wife_id], ix);
}

// A father or a mother is possible while they have fewer than two parents and
// none of that sex. A spouse, child or sibling is always possible.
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

// The menu items for a new relative of the person, as "Add father…" or "New
// father…". `only` keeps one relation. `run` gets the picked relation.
export function relativeItems(
  personId: number,
  ix: FamilyIndices,
  menu: {
    verb: 'Add' | 'New';
    run: (relation: Relation) => void;
    only?: Relation | null;
  }
) {
  const { verb, run, only = null } = menu;
  return addableRelations(personId, ix)
    .filter((r) => only === null || r === only)
    .map((relation) => ({
      label: `${verb} ${RELATION_LABELS[relation].toLowerCase()}…`,
      run: () => {
        run(relation);
      }
    }));
}

// A father is male and a mother is female. A spouse is probably the opposite of
// the person. All others start as male until a change.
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
): FamilyChoice[] {
  const families = ix.spouseFamsByPerson.get(personId) ?? [];
  if (families.length < 2) return [];
  return families.map((f) => {
    const otherId = f.husband_id === personId ? f.wife_id : f.husband_id;
    const other = otherId === null ? undefined : ix.persons.get(otherId);
    return {
      familyId: f.id,
      surname: startingSurname(personId, 'child', ix, f),
      label:
        other === undefined
          ? 'with no other parent'
          : `with ${formatName(other)}`
    };
  });
}

// The names of the children, as "Juho Esimerkki, Anna Esimerkki and 2 more".
// Without a known name, it gives the number of children.
function childNames(childIds: number[], ix: FamilyIndices) {
  const names = [...new Set(childIds)].flatMap((id) => {
    const child = ix.persons.get(id);
    return child === undefined ? [] : [formatName(child)];
  });
  const more = names.length - NAMED_CHILDREN;
  if (names.length === 0) return `${childIds.length} children`;
  const shown = names.slice(0, NAMED_CHILDREN).join(', ');
  return more > 0 ? `${shown} and ${more} more` : shown;
}

// The families where a new spouse can be a parent too: each family with
// children where the person is the only parent. The last choice is a new family
// with no children. It is empty when there is no such family.
export function spouseFamilies(
  personId: number,
  ix: FamilyIndices
): FamilyChoice[] {
  const open = (ix.spouseFamsByPerson.get(personId) ?? []).filter(
    (f) =>
      f.child_ids.length > 0 && (f.husband_id === null || f.wife_id === null)
  );
  if (open.length === 0) return [];
  return [
    ...open.map((f) => ({
      familyId: f.id,
      surname: '',
      label: childNames(f.child_ids, ix)
    })),
    { familyId: 'new' as const, surname: '', label: 'No one' }
  ];
}

function familyChoices(
  personId: number,
  relation: Relation,
  ix: FamilyIndices
) {
  if (relation === 'child') return childFamilies(personId, ix);
  if (relation === 'spouse') return spouseFamilies(personId, ix);
  return [];
}

export function relativeFormProps(
  personId: number,
  relation: Relation,
  ix: FamilyIndices
) {
  const person = ix.persons.get(personId);
  const name = person === undefined ? '' : formatName(person);
  // With many families, the form starts with the first. With one, the server
  // puts the child into that one.
  const family = ix.spouseFamsByPerson.get(personId)?.[0];
  return {
    heading: `${RELATION_LABELS[relation]} of ${name}`,
    sex: startingSex(relation, person?.sex ?? null),
    surname: startingSurname(personId, relation, ix, family),
    families: familyChoices(personId, relation, ix)
  };
}
