import type { MoveTarget } from '@/shared/tree-cut';
import type {
  FamilyRow,
  NewRelative,
  PersonDetails,
  PersonName,
  PersonRow,
  Relation,
  RelativeWho,
  Sex
} from '@/shared/types';

import { answers, asksNothing, writes } from './operation';
import { fieldsOf, isId, isIdOrNull, isString } from './read';

const RELATIONS = new Set<unknown>([
  'father',
  'mother',
  'spouse',
  'child',
  'sibling'
] satisfies Relation[]);

function isRelation(value: unknown): value is Relation {
  return RELATIONS.has(value);
}

// The operation refuses a sex that GEDCOM does not have, with a message.
export function personNameOf(value: unknown): PersonName | null {
  const fields = fieldsOf(value);
  if (fields === null) return null;
  const { given, surname, sex } = fields;
  if (!isString(given) || !isString(surname) || !isString(sex)) return null;
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the operation refuses a wrong sex later
  return { given, surname, sex: sex as Sex };
}

function whoOf(value: unknown): RelativeWho | null {
  const fields = fieldsOf(value);
  if (fields === null) return null;
  return isId(fields.personId)
    ? { personId: fields.personId }
    : personNameOf(value);
}

function relativeOf(value: unknown): NewRelative | null {
  const fields = fieldsOf(value);
  if (fields === null) return null;
  const { relation, familyId } = fields;
  if (!isRelation(relation)) return null;
  const who = whoOf(fields.who);
  if (who === null || !isIdOrNull(familyId)) return null;
  return { relation, who, familyId };
}

function moveTargetOf(value: unknown): MoveTarget | null {
  const fields = fieldsOf(value);
  if (fields === null) return null;
  if (isId(fields.familyId)) return { familyId: fields.familyId };
  if (isId(fields.personId)) return { personId: fields.personId };
  return null;
}

export const TREE_OPERATIONS = {
  persons: asksNothing<PersonRow[]>('persons'),

  families: asksNothing<FamilyRow[]>('families'),

  person: answers<{ personId: number }, PersonDetails>(
    'person',
    '{ personId }',
    ({ personId }) => (isId(personId) ? { personId } : null)
  ),

  // The answer is the id of the relative.
  addRelative: writes<{ personId: number; relative: NewRelative }, number>(
    'Adding the person',
    '{ personId, relative: { relation, who, familyId } }',
    ({ personId, relative }) => {
      const read = relativeOf(relative);
      return isId(personId) && read !== null
        ? { personId, relative: read }
        : null;
    },
    ['tree', 'person']
  ),

  editPerson: writes<{ personId: number; name: PersonName }, undefined>(
    'Changing the name',
    '{ personId, name: { given, surname, sex } }',
    ({ personId, name }) => {
      const read = personNameOf(name);
      return isId(personId) && read !== null ? { personId, name: read } : null;
    },
    ['cards', 'person']
  ),

  unlink: writes<{ personId: number; familyId: number }, undefined>(
    'Removing from the family',
    '{ personId, familyId }',
    ({ personId, familyId }) =>
      isId(personId) && isId(familyId) ? { personId, familyId } : null,
    ['tree', 'person']
  ),

  move: writes<{ personId: number; from: number; to: MoveTarget }, undefined>(
    'Moving the person',
    '{ personId, from, to: { familyId } | { personId } }',
    ({ personId, from, to }) => {
      const target = moveTargetOf(to);
      return isId(personId) && isId(from) && target !== null
        ? { personId, from, to: target }
        : null;
    },
    ['tree', 'person']
  ),

  // The Tags and the Reminders of the person go with the person. The chart
  // moves Root and the selection away from the person first. Then it reads the
  // tree again (Chart.removed). So the operation does not name the tree.
  deletePerson: writes<{ personId: number }, undefined>(
    'Deleting the person',
    '{ personId }',
    ({ personId }) => (isId(personId) ? { personId } : null),
    ['photos', 'reminders']
  )
};
