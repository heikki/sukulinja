// The operations that make a new dataset from some people of this dataset.

import type { DatasetInfo } from '@/common/types';

import { answers } from './operation';
import { isId, isString } from './read';

export const DATASET_OPERATIONS = {
  // Copies the people, with all their data, into a new dataset with the name.
  // This dataset does not change. The people must be one tree through the
  // families among them. The answer is the new dataset, as the registry lists
  // it.
  copyToNewDataset: answers<{ name: string; personIds: number[] }, DatasetInfo>(
    'Making the new dataset',
    '{ name, personIds: [id] }',
    ({ name, personIds }) =>
      isString(name) &&
      Array.isArray(personIds) &&
      personIds.length > 0 &&
      personIds.every(isId)
        ? { name, personIds: [...new Set(personIds)] }
        : null
  )
};
