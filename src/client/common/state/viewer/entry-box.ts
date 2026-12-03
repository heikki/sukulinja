import { computed } from '@lit-labs/signals';

import type { DatasetApi } from '@/client/common/data/dataset-api';
import type { Selected } from '@/client/common/state/people/selected';
import type { Readable } from '@/client/common/state/store';
import type { CitationRow, VolumeCitation } from '@/shared/types';

import type { LinkOpen } from './source-open';

// The kind of the own Box of the source. The kind sets the menu items and the
// result of a removal:
//
// - 'match': the Vision guess for the entry. A person can confirm, edit or
//   discard it.
// - 'hand': the Box of a reference that a person saved by hand but did not
//   convert, as in older versions (ADR-0040). A person can edit or discard it.
// - 'entry': an Entry from the app (ADR-0026). A person edits it in its Entry
//   pane. Its delete deletes all Citations of it.
type SourceBox = 'match' | 'hand' | 'entry';

export interface EntryBox {
  // It is null when the source has no Box.
  kind: Readable<SourceBox | null>;
  // True when a removal deletes the Citation, because the app made it.
  deletes: Readable<boolean>;
  // It is empty when the source cites no Entry.
  people: Readable<VolumeCitation[]>;
  // Deletes the Citation from the app with all Citations of its Entry. It
  // throws ApiError for a refusal.
  deleteMade: (citation: CitationRow) => Promise<void>;
}

export function entryBox(
  api: DatasetApi,
  selected: Selected,
  source: Readable<LinkOpen | null>,
  citations: Readable<VolumeCitation[] | null | 'failed'>
): EntryBox {
  const kind = computed<SourceBox | null>(() => {
    const shown = source.get();
    if (shown?.link?.precision !== 'entry') return null;
    const { citation, link } = shown;
    if (citation.entryId !== null) return 'entry';
    return link.certainty === 'match' ? 'match' : 'hand';
  });

  const deletes = computed(() => kind.get() === 'entry');

  const people = computed(() => {
    const id = source.get()?.citation.entryId ?? null;
    const rows = citations.get();
    if (id === null || !Array.isArray(rows)) return [];
    return rows.filter((r) => r.citation.entryId === id);
  });

  async function deleteMade({ id, entryId }: CitationRow) {
    if (entryId === null) await selected.uncite(id);
    else await api.deleteEntry({ entryId });
  }

  return { kind, deletes, people, deleteMade };
}
