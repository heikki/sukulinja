import type { VolumePins } from './types';

export function sameFacts(a: VolumePins, b: VolumePins | undefined) {
  if (b === undefined) return false;
  const { saved: _a, ...one } = a;
  const { saved: _b, ...other } = b;
  return JSON.stringify(one) === JSON.stringify(other);
}

// A copy with no stamp is the earliest.
export function isLater(a: VolumePins, b: VolumePins | undefined) {
  return b === undefined || (a.saved ?? '') > (b.saved ?? '');
}
