// The estimates of a Volume for Vision Match (ADR-0029, ADR-0032). These are
// the rows with a Link that is an estimate at an Image. There is one row for
// each record, because a Match for one Citation applies to everyone that cites
// the record.

import type { VolumeCitation } from './types';

// The estimates on the Image.
export function estimatesOn(rows: VolumeCitation[], image: number) {
  const byRecord = new Map<string, VolumeCitation>();
  for (const row of rows) {
    const { link } = row;
    if (link.certainty !== 'estimated' || link.precision !== 'image') continue;
    if (link.image !== image) continue;
    const key = row.citation.recordKey;
    if (!byRecord.has(key)) byRecord.set(key, row);
  }
  return [...byRecord.values()];
}

// The estimates in the Volume, by Image, in Image order. Each record is on one
// Image only.
export function estimatesByImage(rows: VolumeCitation[]) {
  const images = new Set<number>();
  for (const { link } of rows) {
    if (link.certainty === 'estimated' && link.precision === 'image') {
      images.add(link.image);
    }
  }
  const seen = new Set<string>();
  return [...images]
    .toSorted((a, b) => a - b)
    .map((image) => ({
      image,
      rows: estimatesOn(rows, image).filter((r) => {
        const key = r.citation.recordKey;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
    }))
    .filter((on) => on.rows.length > 0);
}
