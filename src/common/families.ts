import type { FamilyRow } from '@/common/types';

// The spouse of the person in the Family. The result is null when the person is
// not a spouse of the Family, or when there is no other spouse.
export function otherSpouseOf(fam: FamilyRow, personId: number) {
  if (fam.husband_id === personId) return fam.wife_id;
  if (fam.wife_id === personId) return fam.husband_id;
  return null;
}
