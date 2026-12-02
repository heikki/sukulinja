// The fields of an Entry in GEDCOM 7 (ADR-0033). The export writes them, and
// the import reads them back. The date of its Event is the DATA DATE of the
// citation, which other programs read. Each of its dates and its place is also
// a NOTE on the citation ("Born: 3 MAR 1761", "Place: Pyhäjärvi 2"), as for the
// Annotation (astia-links.ts). The import reads these NOTEs back into the
// Entry. A citation has one DATA DATE, but a baptism has two dates.

import { ENTRY_EVENTS } from '@/common/entry-events';
import type { EntryFields } from '@/common/entry-events';

// The fields in a NOTE. The page number is in the PAGE (ADR-0039).
type Key = Exclude<keyof EntryFields, 'page'>;

// The label of each NOTE and its field. A date has its label from the card
// ("Born", "Baptised" …), for any Event.
const LABELS: ReadonlyArray<readonly [string, Key]> = [
  ...new Map(
    ENTRY_EVENTS.flatMap((e) => e.dates.map((d) => [d.label, d.key] as const))
  ).entries(),
  ['Place', 'place']
];

const NOTE = /^(?<label>[A-Z][a-z]+): (?<value>.+)$/su;

// The NOTEs for the fields of the Entry of the Event. The dates have the labels
// of the Event.
export function entryNotes(
  dates: ReadonlyArray<{ key: Key; label: string }>,
  fields: Pick<EntryFields, Key>
) {
  const named = [...dates, { key: 'place' as const, label: 'Place' }];
  return named.flatMap(({ key, label }) => {
    const value = fields[key];
    return value === null ? [] : [`${label}: ${value}`];
  });
}

// The field and value of a NOTE, or null for any other NOTE.
export function entryNoteOf(note: string): [Key, string] | null {
  const groups = NOTE.exec(note)?.groups;
  if (groups === undefined) return null;
  const found = LABELS.find(([label]) => label === groups.label);
  return found === undefined ? null : [found[1], groups.value!];
}
