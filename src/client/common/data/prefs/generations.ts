// The Generations of the viewer (the Generation limit of the chart). It is a
// preference, not view state, so it is not in the URL (ADR-0004). Each choice
// in Settings updates it. A cookie keeps it (cookie.ts).

import { dropCookie, keepCookie, readCookie } from './cookie';

const DEFAULT_GENERATIONS = 2;

// The last choice, "5+", shows every generation. A finite limit still stops a
// loop in bad data, where a person is their own ancestor.
export const ALL_GENERATIONS = 99;

export const GENERATION_CHOICES: readonly number[] = [
  1,
  2,
  3,
  4,
  ALL_GENERATIONS
];

const COOKIE = 'sl-generations';

export function preferredGenerations() {
  const n = Number(readCookie(COOKIE));
  // An old cookie can hold 5. It now means every generation.
  if (n === 5) return ALL_GENERATIONS;
  return GENERATION_CHOICES.includes(n) ? n : DEFAULT_GENERATIONS;
}

export function setPreferredGenerations(n: number) {
  if (n === DEFAULT_GENERATIONS) dropCookie(COOKIE);
  else keepCookie(COOKIE, String(n));
}
