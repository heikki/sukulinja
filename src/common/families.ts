import type { FamilyRow } from '@/common/types';

// The person's spouse in the Family; null when they aren't one of its
// couple or it has no other.
export function otherSpouseOf(fam: FamilyRow, personId: number) {
  if (fam.husband_id === personId) return fam.wife_id;
  if (fam.wife_id === personId) return fam.husband_id;
  return null;
}
