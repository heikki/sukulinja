import type { LinkOpen, PendingChange } from '@/client/common/state';
import type { VolumeCitation } from '@/shared/types';

// The rows of the Volume that get a Box on the scan. The rows with a Box that
// the pending change replaces are not included, because its own Box takes their
// place. A Conversion moves the Box of the source, which all people that cite
// its record share. An edited Entry moves the Box of all its people. A new
// Entry replaces none.
export function rowsShown(
  rows: VolumeCitation[] | null | 'failed',
  source: LinkOpen | null,
  pending: PendingChange | null
) {
  const replaced = replacedBy(pending, source);
  return (Array.isArray(rows) ? rows : []).filter((r) => !replaced(r));
}

function replacedBy(
  pending: PendingChange | null,
  source: LinkOpen | null
): (row: VolumeCitation) => boolean {
  if (pending?.kind === 'place' && source !== null) {
    const { recordKey } = source.citation;
    return (r) => r.citation.recordKey === recordKey;
  }
  if (pending?.kind === 'edit') {
    const ids = new Set(pending.editing.was.map((p) => p.citationId));
    return (r) => ids.has(r.citation.id);
  }
  return () => false;
}
