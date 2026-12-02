import type { VolumePins } from './types';

// True when two copies of the facts of a Volume are the same, whatever their
// save times.
export function sameFacts(a: VolumePins, b: VolumePins | undefined) {
  if (b === undefined) return false;
  const { saved: _a, ...one } = a;
  const { saved: _b, ...other } = b;
  return JSON.stringify(one) === JSON.stringify(other);
}

// True when `a` was saved after `b`. A copy with no stamp is the earliest.
export function isLater(a: VolumePins, b: VolumePins | undefined) {
  return b === undefined || (a.saved ?? '') > (b.saved ?? '');
}
