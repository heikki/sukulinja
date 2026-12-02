// The people that the assistant leaves out: all people that may be living. Such
// a person has no recorded death, burial or cremation. Their birth is within
// LIVING_YEARS, or their birth year is not known.

import type { PersonRow } from '@/common/types';

export const LIVING_YEARS = 110;

export function mayBeLiving(
  p: Pick<PersonRow, 'died' | 'birth_year' | 'death_year'>,
  thisYear: number
) {
  if (p.died || p.death_year !== null) return false;
  return p.birth_year === null || p.birth_year > thisYear - LIVING_YEARS;
}
