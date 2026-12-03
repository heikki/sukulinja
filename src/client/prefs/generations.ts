// The Generations of the viewer (the Generation limit of the chart). It is a
// preference, not view state, so it is not in the URL (ADR-0004). Each choice
// in Settings updates it. A cookie keeps it (cookie.ts).

import { dropCookie, keepCookie, readCookie } from './cookie';

const DEFAULT_GENERATIONS = 2;
export const MAX_GENERATIONS = 5;

const COOKIE = 'sl-generations';

export function preferredGenerations() {
  const n = Number(readCookie(COOKIE));
  return Number.isInteger(n) && n >= 1 && n <= MAX_GENERATIONS
    ? n
    : DEFAULT_GENERATIONS;
}

export function setPreferredGenerations(n: number) {
  if (n === DEFAULT_GENERATIONS) dropCookie(COOKIE);
  else keepCookie(COOKIE, String(n));
}
