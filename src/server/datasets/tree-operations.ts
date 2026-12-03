// The operations on the people and families of a dataset
// (shared/operations/tree). They use the services of the dataset.

import { answered } from '@/server/common/operations';
import type { Handlers } from '@/server/common/operations';
import type { TREE_OPERATIONS } from '@/shared/operations/tree';

import type { DatasetServices } from './services';

export function treeOperations({
  tree,
  personDetails,
  relatives,
  persons,
  unlinking,
  deletion,
  moving
}: DatasetServices): Handlers<typeof TREE_OPERATIONS> {
  return {
    persons: () => tree.persons(),
    families: () => tree.families(),
    person: ({ personId }) => answered(personDetails(personId), 'person'),
    addRelative: ({ personId, relative }) =>
      answered(relatives.add(personId, relative), 'person').id,
    editPerson({ personId, name }) {
      answered(persons.edit(personId, name), 'person');
    },
    unlink({ personId, familyId }) {
      answered(unlinking.unlink(personId, familyId), 'person');
    },
    move({ personId, from, to }) {
      answered(moving.move(personId, from, to), 'person');
    },
    deletePerson({ personId }) {
      answered(deletion.remove(personId), 'person');
    }
  };
}
