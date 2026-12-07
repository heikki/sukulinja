import type { SyncReport } from '@/shared/types';

import { writes } from './operation';
import { isString, listOf } from './read';

// The parts of a sync. `people` is the people, their names, Facts and places in
// families. `sources` is the sources, Entries and Citations of people, and the
// Facts that the Citations support. `photos` is the Photos and the links of
// people on them.
export const SYNC_PARTS = ['people', 'sources', 'photos'] as const;

export type SyncPart = (typeof SYNC_PARTS)[number];

export function isSyncPart(value: unknown): value is SyncPart {
  return SYNC_PARTS.some((p) => p === value);
}

function syncBody({ dataset, parts }: Record<string, unknown>) {
  if (!isString(dataset) || dataset === '') return null;
  const list = listOf(parts, (p) => (isSyncPart(p) ? p : null));
  return list === null || list.length === 0 ? null : { dataset, parts: list };
}

export const SYNC_OPERATIONS = {
  // Makes this dataset the same as the other dataset of the slug (ADR-0043).
  // The other dataset does not change. `parts` chooses the parts of the sync.
  // The answer tells what changed here.
  syncFrom: writes<{ dataset: string; parts: SyncPart[] }, SyncReport>(
    'Bringing the changes',
    '{ dataset, parts }',
    syncBody,
    ['tree', 'person', 'photos', 'reminders']
  )
};
