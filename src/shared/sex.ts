import type { Sex } from './types';

const SEXES = new Set<unknown>(['M', 'F', 'X', 'U'] satisfies Sex[]);

// True when the value is one of the sexes of GEDCOM 7.
export function isSex(value: unknown): value is Sex {
  return SEXES.has(value);
}
