// The names and order of church-book series, and the short labels of Volumes.
// The Volumes list and the Volume picker show them.

import type { BookKind, ChurchBookVolume, Years } from '@/shared/types';

// Each church-book series by its short name, in the list order of the books of
// a parish. The rippikirjat come first.
export const SERIES: ReadonlyArray<{ kind: BookKind; name: string }> = [
  { kind: 'rippi', name: 'Rippikirjat' },
  { kind: 'lasten', name: 'Lastenkirjat' },
  { kind: 'kastetut', name: 'Kastetut' },
  { kind: 'vihityt', name: 'Vihityt' },
  { kind: 'haudatut', name: 'Haudatut' }
];

export function seriesName(kind: BookKind | null) {
  return SERIES.find((s) => s.kind === kind)?.name ?? '';
}

function seriesOrder(kind: BookKind | null) {
  const at = SERIES.findIndex((s) => s.kind === kind);
  return at === -1 ? SERIES.length : at;
}

export function yearsText(years: Years | null) {
  if (years === null) return '';
  return years.from === years.to
    ? `${years.from}`
    : `${years.from}–${years.to}`;
}

// Sorts by series, then by first year. A Volume with unreadable years is last
// in its series.
export function bySeries<T extends Pick<ChurchBookVolume, 'kind' | 'years'>>(
  a: T,
  b: T
) {
  const series = seriesOrder(a.kind) - seriesOrder(b.kind);
  if (series !== 0) return series;
  return (a.years?.from ?? Infinity) - (b.years?.from ?? Infinity);
}

// An archival code at the start of an Astia label, in this form or a similar
// form: "I Aa:10", "I Aa: 10", "IAa:10", "I Aa 10b", "Aa:10". A book of SSHY
// can also have a part: "I Aa:19-II".
const CODE =
  /^(?:[IVX]+\s*)?[A-Z][a-z]?\s*:?\s*\d+[a-z]?(?:-[IVX]+(?= )|(?![\p{L}\d]))/u;

// A label without a code becomes shorter. It loses the text that its series and
// years next to it give. The rest is its villages, or "–".
export function volumeCode(label: string) {
  const code = CODE.exec(label)?.[0];
  if (code !== undefined) return code.replaceAll(/\s+/gu, ' ');
  const rest = label
    .replace(/\s*\(\d{4}(?:-\d{4})?\)\s*$/u, '')
    .split(',')
    .slice(1)
    .filter((part) => !/^\s*[\d\s,-]+$/u.test(part))
    .join(',')
    .trim();
  return rest === '' ? '–' : rest;
}

// The mark of a Volume with Images from SSHY. It also tells when Astia has
// digitized the Volume since. The result is null for a Volume of Astia.
export function sshyMark(at: ChurchBookVolume['sshy']) {
  if (at === null) return null;
  return at.astiaHas
    ? { now: 'now in Astia', title: 'Astia has digitized this volume' }
    : { now: null, title: 'Its images come from SSHY' };
}
