// The operations on the tree of a dataset. They give the people and families
// for the chart, and one person for the panel. They also add, rename, unlink,
// move and delete people.

import type { MoveTarget } from '@/common/tree-cut';
import type {
  FamilyRow,
  NewRelative,
  PersonDetails,
  PersonName,
  PersonRow,
  Relation,
  RelativeWho,
  Sex
} from '@/common/types';

import { answers, asksNothing } from './operation';
import { fieldsOf, isId, isIdOrNull, isString } from './read';

const RELATIONS = new Set<string>([
  'father',
  'mother',
  'spouse',
  'child',
  'sibling'
]);

// Reads `{ given, surname, sex }`, each a string. The operation refuses a sex
// that GEDCOM does not have, with a message.
export function personNameOf(value: unknown): PersonName | null {
  const fields = fieldsOf(value);
  if (fields === null) return null;
  const { given, surname, sex } = fields;
  if (!isString(given) || !isString(surname) || !isString(sex)) return null;
  return { given, surname, sex: sex as Sex };
}

// Reads a name, or `{ personId }` for a person in the tree.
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
  if (!isString(relation) || !RELATIONS.has(relation)) return null;
  const who = whoOf(fields.who);
  if (who === null || !isIdOrNull(familyId)) return null;
  return { relation: relation as Relation, who, familyId };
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

  // A person as the panel shows the person.
  person: answers<{ personId: number }, PersonDetails>(
    'person',
    '{ personId }',
    ({ personId }) => (isId(personId) ? { personId } : null)
  ),

  // Adds a new person to the tree as a relative of the person, or puts a person
  // of the tree in place as one. The answer is the id of the relative.
  addRelative: answers<{ personId: number; relative: NewRelative }, number>(
    'Adding the person',
    '{ personId, relative: { relation, who, familyId } }',
    ({ personId, relative }) => {
      const read = relativeOf(relative);
      return isId(personId) && read !== null
        ? { personId, relative: read }
        : null;
    }
  ),

  editPerson: answers<{ personId: number; name: PersonName }, undefined>(
    'Changing the name',
    '{ personId, name: { given, surname, sex } }',
    ({ personId, name }) => {
      const read = personNameOf(name);
      return isId(personId) && read !== null ? { personId, name: read } : null;
    }
  ),

  // Removes the person from the family, as a child or a parent.
  unlink: answers<{ personId: number; familyId: number }, undefined>(
    'Removing from the family',
    '{ personId, familyId }',
    ({ personId, familyId }) =>
      isId(personId) && isId(familyId) ? { personId, familyId } : null
  ),

  move: answers<{ personId: number; from: number; to: MoveTarget }, undefined>(
    'Moving the person',
    '{ personId, from, to: { familyId } | { personId } }',
    ({ personId, from, to }) => {
      const target = moveTargetOf(to);
      return isId(personId) && isId(from) && target !== null
        ? { personId, from, to: target }
        : null;
    }
  ),

  // Deletes the person, with all data of the person.
  deletePerson: answers<{ personId: number }, undefined>(
    'Deleting the person',
    '{ personId }',
    ({ personId }) => (isId(personId) ? { personId } : null)
  )
};
