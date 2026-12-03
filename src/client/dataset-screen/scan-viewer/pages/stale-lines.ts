import { rowName } from '@/client/dataset-screen/scan-viewer/entry-pane/citations';
import type { PersonRow, StalePin, VolumeCitation } from '@/shared/types';

function byImage(a: StalePin, b: StalePin) {
  return a.image - b.image;
}

function pagesOf(pages: number[]) {
  return pages.length === 1 ? `p. ${pages[0]}` : `pp. ${pages.join('–')}`;
}

// When no citation of the Volume cites it, the result is the record or nothing.
function citing(
  pin: StalePin,
  rows: VolumeCitation[],
  persons: Map<number, PersonRow>
) {
  const of = rows.filter((r) => r.citation.recordKey === pin.recordKey);
  if (of.length === 0) {
    return pin.record === undefined ? 'a reference' : `record ${pin.record}`;
  }
  return of
    .map((r) => {
      const entry = r.citation.entry;
      const name = rowName(persons, r);
      return entry === null ? name : `${name}, ${entry}`;
    })
    .join('; ');
}

// The pins placed by hand come first, then the matches of the vision model,
// then the Page pins (one for each Image and pages).
export function staleLines(
  stale: StalePin[],
  rows: VolumeCitation[],
  persons: Map<number, PersonRow>
) {
  const entries = stale.filter(
    (p) => p.kind === 'record' || p.kind === 'reference'
  );
  const byHand = entries.filter((p) => p.by === 'hand').toSorted(byImage);
  const matches = entries.filter((p) => p.by === 'vision').toSorted(byImage);
  const pages = new Map<string, StalePin>();
  for (const p of stale.filter((s) => s.kind === 'page').toSorted(byImage)) {
    pages.set(`${p.image} ${pagesOf(p.pages ?? [])}`, p);
  }
  return [
    ...byHand.map(
      (p) => `By hand: ${citing(p, rows, persons)}, Image ${p.image}`
    ),
    ...matches.map(
      (p) => `Match: ${citing(p, rows, persons)}, Image ${p.image}`
    ),
    ...[...pages.values()].map(
      (p) => `Page pin: ${pagesOf(p.pages ?? [])}, Image ${p.image}`
    )
  ];
}
