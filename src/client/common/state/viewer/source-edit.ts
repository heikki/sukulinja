import type { Source } from '@/client/common/state/people/sources';
import type { Readable } from '@/client/common/state/store';
import type { VolumeCitation } from '@/shared/types';

import { viewerOpening } from './source-open';
import type { LinkOpen } from './source-open';

interface EditDeps {
  source: Readable<LinkOpen | null>;
  citations: Readable<VolumeCitation[] | null | 'failed'>;
  leave: (go: () => void) => void;
  openNow: (next: LinkOpen) => void;
  editEntry: () => void;
}

// The edit of a source of an Entry from _Sources_.
//
// True when the source cites an Entry with a Box. Only then can its Entry pane
// open for an edit.
export function editsInViewer({ citation, status }: Source) {
  return citation.entryId !== null && status?.link?.precision === 'entry';
}

// - `edit` opens the source, as `openSource` does. Then the Entry pane opens
//   for an edit, as _Edit_ on its Box does. The result is false when
//   `editsInViewer` is false. Then nothing opens.
// - The edit needs the people of the Entry from the citations of the Volume.
//   So the viewer calls `known` after each load of them. When the load fails,
//   no edit starts.
// - Each move of the viewer calls `forget`, so no old edit starts later.
export function sourceEditing(deps: EditDeps) {
  let editing: number | null = null;

  function known() {
    const rows = deps.citations.get();
    if (editing === null || rows === null) return;
    const wanted = editing;
    editing = null;
    const shown = deps.source.get()?.citation.id === wanted;
    if (shown && Array.isArray(rows)) deps.editEntry();
  }

  function edit(from: Source) {
    const next = viewerOpening(from);
    if (next === null || !editsInViewer(from)) return false;
    deps.leave(() => {
      deps.openNow(next);
      editing = from.citation.id;
      known();
    });
    return true;
  }

  return {
    edit,
    known,
    forget() {
      editing = null;
    }
  };
}
