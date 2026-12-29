import type { PhotoFilter } from '@/client/common/state/photos';
import type { PhotoRow } from '@/shared/types';

// A Photo with no person has no text.
export function peopleLine(n: number) {
  if (n === 0) return null;
  return n === 1 ? '1 person' : `${n} people`;
}

function photos(n: number) {
  return n === 1 ? '1 photo' : `${n} photos`;
}

// The foot of the Photos view: "12 photos · 3 with no one".
export function photosSummary(shown: ReadonlyArray<{ people: unknown[] }>) {
  const alone = shown.filter((p) => p.people.length === 0).length;
  const all = photos(shown.length);
  return alone === 0 ? all : `${all} · ${alone} with no one`;
}

// The words of the bar in the Choose mode.
export function chosenLine(n: number) {
  return n === 0 ? 'Choose photos' : `${photos(n)} chosen`;
}

// The Origin that the form of new Photos starts with. It is the Origin of the
// filter. With no filter, it is the Origin of the newest Photo that has one,
// because a person often adds the Photos of one album in many parts.
export function originForNew(
  all: PhotoRow[] | null | 'failed',
  filter: PhotoFilter
) {
  if ('origin' in filter) return filter.origin ?? '';
  if (!Array.isArray(all)) return '';
  let newest: PhotoRow | null = null;
  for (const p of all) {
    if (p.origin !== null && p.id > (newest?.id ?? 0)) newest = p;
  }
  return newest?.origin ?? '';
}
