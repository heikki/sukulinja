import { answered, notFound } from '@/server/common/operations';
import type { Handlers } from '@/server/common/operations';
import type { FACT_OPERATIONS } from '@/shared/operations/facts';

import type { Facts } from './facts';

export function factOperations(facts: Facts): Handlers<typeof FACT_OPERATIONS> {
  return {
    places: () => facts.places(),
    addFact: ({ personId, fact }) =>
      answered(facts.add(personId, fact), 'person').id,
    editFact({ personId, factId, fields }) {
      answered(facts.edit(personId, factId, fields), 'fact');
    },
    deleteFact({ personId, factId }) {
      if (!facts.remove(personId, factId)) throw notFound('fact');
    }
  };
}
