// The input and the output of a Vision Match search (find.ts). The input is the
// Volumes to search and the person to look for. The output is the confirmed
// entry, or the reason for no Match. A find-entry "found" near the estimated
// Image confirms the entry.

import type { Years } from '@/common/types';

import type { ChurchBookRef } from '../record';
import type { Fractions, Person } from './reader';

// The maximum distance from the estimated Image for a search.
const WINDOW = 3;

// A Volume that the resolution offers for the reference. It has its number of
// Images, the years from its label, and its linked Image when the resolution
// knows one.
export interface Candidate {
  volumeId: string;
  volume: string;
  images: number;
  years: Years | null;
  start: number | null;
}

// The location where the vision model confirmed the entry.
export interface Match {
  confirmed: true;
  volumeId: string;
  volume: string;
  image: number;
  // The location of the entry on the Image. A Match saves only with a Box.
  box: Fractions;
}

// The reason why a search confirmed no Match.
export type MissReason =
  | 'name not found'
  | 'unreadable'
  | 'no candidate volume'
  | 'no name'
  | 'no box';

// The Image and the Images around it, nearest first, as far as a search looks.
export function around(image: number, images: number) {
  const out = [image];
  for (let d = 1; d <= WINDOW; d++) {
    out.push(image + d, image - d);
  }
  return out.filter((n) => n >= 1 && n <= images);
}

// The person that the Reader looks for: the person of a reference, with the
// other known data. `named` is set only when it is not empty. Thus a rippikirja
// reference asks the same question as before, and its cached readings stay
// valid.
export function personOf(ref: ChurchBookRef, name: string): Person {
  return {
    name,
    date: ref.date,
    village: ref.places[0] ?? null,
    household: ref.household,
    ...(ref.named.length > 0 ? { named: ref.named } : {})
  };
}
