import { certaintyHeading } from '@/client/common/data/link-labels';
import { formatDates } from '@/client/common/data/person-labels';
import { eventRoles } from '@/shared/entries/events';
import type { Box, Certainty, PersonRow, VolumeCitation } from '@/shared/types';

// The years of the person of a row, because names repeat in a family. A person
// that is not in the tree has none.
export function rowDates(persons: Map<number, PersonRow>, row: VolumeCitation) {
  const person = persons.get(row.personId);
  return person === undefined ? '' : formatDates(person);
}

// The place of the Role of a row in the Roles of its Event. A baptism thus
// gives the child, the father and the mother. A row with no Role comes after.
function roleRank({ citation }: VolumeCitation) {
  const roles = eventRoles(citation.event).map((r) => r.role);
  const rank = citation.role === null ? -1 : roles.indexOf(citation.role);
  return rank === -1 ? roles.length : rank;
}

// Entries in their order on the Image, where the model gave the location. The
// people of one entry are in the order of their Roles. The others are by name.
function byPlace(nameOf: (row: VolumeCitation) => string) {
  return (a: VolumeCitation, b: VolumeCitation) => {
    const top = (boxOf(a)?.top ?? Infinity) - (boxOf(b)?.top ?? Infinity);
    if (top !== 0 && !Number.isNaN(top)) return top;
    const same = a.citation.recordKey === b.citation.recordKey;
    const role = same ? roleRank(a) - roleRank(b) : 0;
    if (role !== 0) return role;
    return nameOf(a).localeCompare(nameOf(b), 'fi');
  };
}

// The groups in order. The Entries placed by hand come first, under no heading.
const GROUPED: Certainty[] = ['hand', 'match', 'estimated'];

// The rows of the Volume that link the shown Image, in groups by their source
// of truth: Entries placed by hand, then Matches that wait for a confirm, then
// Estimates. Rows that are known only to be in the Volume are not included,
// because their Image is not known.
export function groupCitations(
  rows: VolumeCitation[],
  image: number,
  nameOf: (row: VolumeCitation) => string
) {
  const shown = rows.filter((r) => imageOf(r) === image);
  const order = byPlace(nameOf);
  return GROUPED.map((certainty) => ({
    label: certaintyHeading(certainty),
    rows: shown.filter((r) => r.link.certainty === certainty).toSorted(order)
  })).filter((g) => g.rows.length > 0);
}

export function imageOf(row: VolumeCitation) {
  return 'image' in row.link ? row.link.image : null;
}

export function citedImages(rows: VolumeCitation[]) {
  const images = new Set<number>();
  for (const row of rows) {
    const image = imageOf(row);
    if (image !== null) images.add(image);
  }
  return [...images].toSorted((a, b) => a - b);
}

export function boxOf(row: VolumeCitation) {
  return row.link.precision === 'entry' ? row.link.box : null;
}

interface Entry {
  key: string;
  box: Box;
  rows: VolumeCitation[];
}

export function entriesOn(rows: VolumeCitation[], image: number) {
  const entries = new Map<string, Entry>();
  for (const row of rows) {
    const box = boxOf(row);
    if (imageOf(row) !== image || box === null) continue;
    const key = row.citation.recordKey;
    const entry = entries.get(key) ?? { key, box, rows: [] };
    entry.rows.push(row);
    entries.set(key, entry);
  }
  return [...entries.values()];
}
