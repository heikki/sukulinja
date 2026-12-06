import type { SyncReport } from '@/shared/types';

import { writes } from './operation';
import { isString } from './read';

export const SYNC_OPERATIONS = {
  // Makes this dataset the same as the other dataset of the slug (ADR-0043).
  // The other dataset does not change. The answer tells what changed here.
  syncFrom: writes<{ dataset: string }, SyncReport>(
    'Bringing the changes',
    '{ dataset }',
    ({ dataset }) => (isString(dataset) && dataset !== '' ? { dataset } : null),
    ['tree', 'person', 'photos']
  )
};
