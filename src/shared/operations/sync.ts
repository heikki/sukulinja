import type { SyncPart, SyncReport } from '@/shared/types';

import { writes } from './operation';
import { isString, listOf } from './read';

const PARTS = new Set<unknown>(['people', 'photos']);

function partOf(value: unknown) {
  return PARTS.has(value) ? (value as SyncPart) : null;
}

// No `parts` means each part.
function syncBody({ dataset, parts }: Record<string, unknown>) {
  if (!isString(dataset) || dataset === '') return null;
  if (parts === undefined) return { dataset };
  const list = listOf(parts, partOf);
  return list === null || list.length === 0 ? null : { dataset, parts: list };
}

export const SYNC_OPERATIONS = {
  // Makes this dataset the same as the other dataset of the slug (ADR-0043).
  // The other dataset does not change. `parts` chooses the parts of the sync.
  // The answer tells what changed here.
  syncFrom: writes<{ dataset: string; parts?: SyncPart[] }, SyncReport>(
    'Bringing the changes',
    '{ dataset, parts? }',
    syncBody,
    ['tree', 'person', 'photos']
  )
};
