// The operations on the Changes of a dataset: list them, and forget all of
// them.

import type { Change } from '@/common/types';

import { asksNothing } from './operation';

export const CHANGE_OPERATIONS = {
  // Every Change to the dataset, newest first.
  changes: asksNothing<Change[]>('Changes'),

  clearChanges: asksNothing<undefined>('Clearing the Changes')
};
