import { readingOrder } from '@/client/common/components/box-stage/geometry';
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

// The rows of one group in their order on the Image. The entries come in the
// order that a reader reads their Boxes. The people of one entry are in the
// order of their Roles. The rows with no Box come last, by name.
function byPlace(
  rows: VolumeCitation[],
  image: number,
  nameOf: (row: VolumeCitation) => string
) {
  function byName(a: VolumeCitation, b: VolumeCitation) {
    return nameOf(a).localeCompare(nameOf(b), 'fi');
  }
  function byRole(a: VolumeCitation, b: VolumeCitation) {
    const role = roleRank(a) - roleRank(b);
    return role === 0 ? byName(a, b) : role;
  }
  const entries = readingOrder(entriesOn(rows, image), (e) => e.box);
  return [
    ...entries.flatMap((e) => e.rows.toSorted(byRole)),
    ...rows.filter((r) => boxOf(r) === null).toSorted(byName)
  ];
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
  return GROUPED.map((certainty) => ({
    label: certaintyHeading(certainty),
    rows: byPlace(
      shown.filter((r) => r.link.certainty === certainty),
      image,
      nameOf
    )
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
