// LayoutIndices is the input of the build pipeline: maps and counts from the
// loaded persons and families. Every builder reads from it. The query helpers
// below use that shape. The build/ files use them to filter known persons,
// present children and meaningful spouse fams.

import { otherSpouseOf } from '@/shared/families';
import type { FamilyRow, PersonRow } from '@/shared/types';

export interface LayoutIndices {
  persons: Map<number, PersonRow>;
  parentFamByPerson: Map<number, FamilyRow>;
  spouseFamsByPerson: Map<number, FamilyRow[]>;
  levels: number;
  // True when the Aunts/Uncles show their marriages and the cousins of Root.
  cousins?: boolean;
  // buildChart sets this from Dims: the centre-to-centre distance of the two
  // cards of a Couple, in slot units. It is below 1, because the gap of a
  // Couple is narrower.
  couplePitch?: number;
}

export function couplePitch(ix: LayoutIndices) {
  return ix.couplePitch ?? 1;
}

export function isPersonKnown(
  personId: number | null,
  ix: LayoutIndices
): personId is number {
  return personId !== null && ix.persons.has(personId);
}

// The known husband and wife of a Family. An unknown parent gives null.
export function knownParents(fam: FamilyRow, ix: LayoutIndices) {
  return {
    husbandId: isPersonKnown(fam.husband_id, ix) ? fam.husband_id : null,
    wifeId: isPersonKnown(fam.wife_id, ix) ? fam.wife_id : null
  };
}

export function presentChildren(fam: FamilyRow, ix: LayoutIndices) {
  return fam.child_ids.filter((cid) => ix.persons.has(cid));
}

// A person has bloodline ancestry when their parent Family has at least one
// known adult. This is the same as the render rule of buildAncestorStack: a
// couple with two unknown adults uses no row.
export function hasKnownAncestry(personId: number | null, ix: LayoutIndices) {
  if (!isPersonKnown(personId, ix)) return false;
  const fam = ix.parentFamByPerson.get(personId);
  if (fam === undefined) return false;
  return isPersonKnown(fam.husband_id, ix) || isPersonKnown(fam.wife_id, ix);
}

export function isMeaningfulSpouseFam(
  fam: FamilyRow,
  personId: number,
  ix: LayoutIndices
) {
  return (
    presentChildren(fam, ix).length > 0 || otherSpouseOf(fam, personId) !== null
  );
}

// The side of the spouse in the Couple of a person: 1 (right) for a husband,
// -1 (left) for a wife. A person with no meaningful marriage gets the side from
// their sex. An unknown sex counts as a wife.
export function spouseSide(personId: number, ix: LayoutIndices): 1 | -1 {
  const fams = (ix.spouseFamsByPerson.get(personId) ?? []).filter((f) =>
    isMeaningfulSpouseFam(f, personId, ix)
  );
  if (fams.some((f) => f.husband_id === personId)) return 1;
  if (fams.some((f) => f.wife_id === personId)) return -1;
  return ix.persons.get(personId)?.sex === 'M' ? 1 : -1;
}
