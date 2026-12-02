import type { AppState, LinkOpen } from '@/client/state';

import { formatName } from '../tree-view/renderer';

// The other people in the Volume with the same Conversion as the source, by
// name. Their Box moves or goes with it.
export function alsoCiting(state: AppState, source: LinkOpen): string[] {
  const rows = state.viewer.citations.get();
  const { recordKey, id } = source.citation;
  if (!Array.isArray(rows)) return [];
  const persons = state.chart.people.get().persons;
  return rows
    .filter((r) => r.citation.recordKey === recordKey && r.citation.id !== id)
    .map((r) => {
      const person = persons.get(r.personId);
      return person === undefined ? null : formatName(person);
    })
    .filter((n) => n !== null);
}
