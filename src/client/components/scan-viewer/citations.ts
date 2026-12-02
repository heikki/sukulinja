import { certaintyHeading } from '@/client/link-labels';
import type { Box, Certainty, PersonRow, VolumeCitation } from '@/common/types';

import { formatDates, formatName } from '../tree-view/renderer';

// The name of the person of a row, or the name in the record for a person that
// is not in the tree.
export function rowName(persons: Map<number, PersonRow>, row: VolumeCitation) {
  const person = persons.get(row.personId);
  return person === undefined
    ? (row.citation.record?.name ?? '—')
    : formatName(person);
}

// The years of the person of a row, because names repeat in a family. A person
// that is not in the tree has none.
export function rowDates(persons: Map<number, PersonRow>, row: VolumeCitation) {
  const person = persons.get(row.personId);
  return person === undefined ? '' : formatDates(person);
}

// Entries in their order on the Image, where the model gave the location. The
// others are by name.
function byPlace(nameOf: (row: VolumeCitation) => string) {
  return (a: VolumeCitation, b: VolumeCitation) => {
    const top = (boxOf(a)?.top ?? Infinity) - (boxOf(b)?.top ?? Infinity);
    if (top !== 0 && !Number.isNaN(top)) return top;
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

// The Image of the Link of a row, or null for a row that is known only to be in
// the Volume.
export function imageOf(row: VolumeCitation) {
  return 'image' in row.link ? row.link.image : null;
}

// The Images that the rows of the Volume link, in order, each one time.
export function citedImages(rows: VolumeCitation[]) {
  const images = new Set<number>();
  for (const row of rows) {
    const image = imageOf(row);
    if (image !== null) images.add(image);
  }
  return [...images].toSorted((a, b) => a - b);
}

// The location of the entry of a row on its Image, when its Link is at the
// entry.
export function boxOf(row: VolumeCitation) {
  return row.link.precision === 'entry' ? row.link.box : null;
}

// A marked entry on an Image, by the shared recordKey of its Citations.
export interface Entry {
  key: string;
  box: Box;
  rows: VolumeCitation[];
}

// The marked entries on the shown Image: one for each record, with the rows of
// all people that cite it.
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
