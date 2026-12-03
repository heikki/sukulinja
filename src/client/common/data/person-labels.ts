// The name and the years of a person as the app shows them, on the chart, in
// the panel, in the search and in the lists.

import type { PersonRow, VolumeCitation } from '@/shared/types';

export function formatName(p: PersonRow) {
  const given = (p.given ?? '').trim();
  const surname = (p.surname ?? '').trim();
  const joined = [given, surname].filter((s) => s.length > 0).join(' ');
  return joined.length > 0 ? joined : '—';
}

// A death without a year: a Latin cross. Its text presentation selector stops
// macOS from drawing it as an emoji. It draws one size larger (`.cross`),
// because at the size of the dates it looks like a dot.
export const CROSS = '\u271D\uFE0E';

// Birth and death years: "1890 – 1943", and only "1990" for the living. A death
// without a year is a cross. So "1890 –" does not look like a living person, as
// it often does in other apps. An unknown birth is not shown: "– 1943". With
// neither year, it is "Deceased".
export function formatDates(p: PersonRow) {
  const born = p.birth_year === null ? '' : String(p.birth_year);
  if (!p.died) return born;
  if (p.death_year !== null) return `${born} – ${p.death_year}`.trim();
  return born === '' ? 'Deceased' : `${born} – ${CROSS}`;
}

// The name of the person of a Volume Citation. A person that is not in the tree
// has the name from the record.
export function rowName(persons: Map<number, PersonRow>, row: VolumeCitation) {
  const person = persons.get(row.personId);
  return person === undefined
    ? (row.citation.record?.name ?? '—')
    : formatName(person);
}
