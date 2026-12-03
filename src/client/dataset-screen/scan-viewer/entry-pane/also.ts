import { formatName } from '@/client/common/data/person-labels';
import type { AppState, LinkOpen } from '@/client/common/state';

// Their Box moves or goes with it.
export function alsoCiting(state: AppState, source: LinkOpen): string[] {
  const rows = state.viewer.citations.get();
  const { recordKey, id } = source.citation;
  if (!Array.isArray(rows)) return [];
  const persons = state.tree.people.get().persons;
  return rows
    .filter((r) => r.citation.recordKey === recordKey && r.citation.id !== id)
    .map((r) => {
      const person = persons.get(r.personId);
      return person === undefined ? null : formatName(person);
    })
    .filter((n) => n !== null);
}
