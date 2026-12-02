// The operations on the Facts of a person. They give the places of the Facts.
// They add, change or delete a Fact of the person or of a marriage of the
// person.

import type { FactFields, NewFact } from '@/common/types';

import { answers, asksNothing } from './operation';
import { fieldsOf, isId, isIdOrNull, isString } from './read';

// Reads `{ date, place, address, value, type }`, each a string. A left-out
// `address` becomes empty.
function fieldsOfFact(value: unknown): FactFields | null {
  const fields = fieldsOf(value);
  if (fields === null) return null;
  const { date, place, value: said, type, address = '' } = fields;
  if (!isString(date) || !isString(place) || !isString(address)) return null;
  if (!isString(said) || !isString(type)) return null;
  return { date, place, address, value: said, type };
}

// Reads the fields, a `tag`, and `familyId` as a number or null.
function newFactOf(value: unknown): NewFact | null {
  const read = fieldsOfFact(value);
  const fields = fieldsOf(value);
  if (read === null || fields === null) return null;
  const { tag, familyId } = fields;
  if (!isString(tag) || !isIdOrNull(familyId)) return null;
  return { ...read, tag, familyId };
}

export const FACT_OPERATIONS = {
  // The places that the Facts of the dataset name. The most frequent place is
  // first.
  places: asksNothing<string[]>('Places'),

  // Adds a Fact to the person, or to a family of the person. The answer is the
  // id of the Fact.
  addFact: answers<{ personId: number; fact: NewFact }, number>(
    'Adding the event',
    '{ personId, fact: { tag, familyId, date, place, address?, value, type } }',
    ({ personId, fact }) => {
      const read = newFactOf(fact);
      return isId(personId) && read !== null ? { personId, fact: read } : null;
    }
  ),

  // Changes the values of a Fact of the person, or of a family of the person.
  editFact: answers<
    { personId: number; factId: number; fields: FactFields },
    undefined
  >(
    'Saving the event',
    '{ personId, factId, fields: { date, place, address?, value, type } }',
    ({ personId, factId, fields }) => {
      const read = fieldsOfFact(fields);
      return isId(personId) && isId(factId) && read !== null
        ? { personId, factId, fields: read }
        : null;
    }
  ),

  // Deletes a Fact. Its Citations move to its person or family.
  deleteFact: answers<{ personId: number; factId: number }, undefined>(
    'Deleting the event',
    '{ personId, factId }',
    ({ personId, factId }) =>
      isId(personId) && isId(factId) ? { personId, factId } : null
  )
};
