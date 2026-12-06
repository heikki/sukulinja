import type { FactFields, NewFact } from '@/shared/types';

import { asksNothing, writes } from './operation';
import { fieldsOf, isId, isIdOrNull, isString } from './read';

// A left-out `address` becomes empty.
function fieldsOfFact(value: unknown): FactFields | null {
  const fields = fieldsOf(value);
  if (fields === null) return null;
  const { date, place, value: said, type, address = '' } = fields;
  if (!isString(date) || !isString(place) || !isString(address)) return null;
  if (!isString(said) || !isString(type)) return null;
  return { date, place, address, value: said, type };
}

function newFactOf(value: unknown): NewFact | null {
  const read = fieldsOfFact(value);
  const fields = fieldsOf(value);
  if (read === null || fields === null) return null;
  const { tag, familyId } = fields;
  if (!isString(tag) || !isIdOrNull(familyId)) return null;
  return { ...read, tag, familyId };
}

// A Fact write reads the tree again. A new birth date can move the person
// among their siblings.
export const FACT_OPERATIONS = {
  // The most frequent place is first.
  places: asksNothing<string[]>('Places'),

  // The answer is the id of the Fact.
  addFact: writes<{ personId: number; fact: NewFact }, number>(
    'Adding the event',
    '{ personId, fact: { tag, familyId, date, place, address?, value, type } }',
    ({ personId, fact }) => {
      const read = newFactOf(fact);
      return isId(personId) && read !== null ? { personId, fact: read } : null;
    },
    ['tree', 'person']
  ),

  editFact: writes<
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
    },
    ['tree', 'person']
  ),

  // Its Citations move to its person or family.
  deleteFact: writes<{ personId: number; factId: number }, undefined>(
    'Deleting the event',
    '{ personId, factId }',
    ({ personId, factId }) =>
      isId(personId) && isId(factId) ? { personId, factId } : null,
    ['tree', 'person']
  )
};
