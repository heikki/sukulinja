// The Ancestor stack, of the bloodline only: the recursive pyramid above the
// Parent row. It returns the parent FamilyNode of `kidId`. The caller gives the
// kids slot: a single Anchor at depth ≥ 2, or the full Aunts/Uncles sibship at
// depth 1 from parent-row. The Tie position follows ADR-0001.

import { buildCenteredFamily } from './family';
import { couplePitch, hasKnownAncestry, isPersonKnown } from './indices';
import type { LayoutIndices } from './indices';
import type { FamilyNode, PersonSlot } from './nodes/family-node';
import { PersonNode } from './nodes/person-node';

export function buildAncestorStack(
  kidId: number,
  kidDepth: number,
  kidChartX: number,
  kids: readonly PersonSlot[],
  ix: LayoutIndices,
  // True when the spouse of kidId in this couple has no bloodline ancestry.
  // Then the shift collapses (see ancestorShift). So a lone pyramid does not
  // move away from the column of Root with nothing on the other side to balance
  // it.
  siblingEmpty = false
): FamilyNode | null {
  if (kidDepth >= ix.levels) return null;
  const fam = ix.parentFamByPerson.get(kidId);
  if (fam === undefined) return null;

  const kidSex = ix.persons.get(kidId)?.sex;
  // ancestorLevels keeps the pyramid compact when the ancestry is less deep
  // than the slider. buildChart sets it from the actual depth.
  const effectiveLevels = ix.ancestorLevels ?? ix.levels;
  const tieXLocal = ancestorShift(
    kidSex,
    kidDepth,
    effectiveLevels,
    siblingEmpty
  );
  const pitch = couplePitch(ix);
  const husbandChartX = kidChartX + tieXLocal - pitch / 2;
  const wifeChartX = kidChartX + tieXLocal + pitch / 2;

  // The pyramid of each parent (one level up) collapses when its spouse here
  // has no ancestry. So each parent gets the empty state of the OTHER parent.
  const husbandHasAnc = hasKnownAncestry(fam.husband_id, ix);
  const wifeHasAnc = hasKnownAncestry(fam.wife_id, ix);

  const husbandNode = buildAncestorPerson(
    fam.husband_id,
    kidDepth + 1,
    husbandChartX,
    ix,
    !wifeHasAnc
  );
  const wifeNode = buildAncestorPerson(
    fam.wife_id,
    kidDepth + 1,
    wifeChartX,
    ix,
    !husbandHasAnc
  );
  if (husbandNode === null && wifeNode === null) return null;

  return buildCenteredFamily({
    famId: fam.id,
    husband: husbandNode,
    wife: wifeNode,
    kids,
    tieXLocal,
    couplePitch: pitch
  });
}

// No marriages, because ADR-0002 hides step-fams above the Parent row.
function buildAncestorPerson(
  personId: number | null,
  depth: number,
  chartX: number,
  ix: LayoutIndices,
  siblingEmpty = false
): PersonNode | null {
  if (!isPersonKnown(personId, ix)) return null;
  const kid: PersonSlot = { node: null, personId, localX: 0 };
  const childhood = buildAncestorStack(
    personId,
    depth,
    chartX,
    [kid],
    ix,
    siblingEmpty
  );
  return new PersonNode(personId, childhood, [], null);
}

// ADR-0001: a signed slot offset. Its magnitude is (2^remainingAbove − 1) / 2.
// Its sign comes from the sex of the kid: male → left/negative, female →
// right/positive. That magnitude gives space for a balanced subtree on the
// opposite side. When the sibling ancestry is empty, there is nothing to
// balance, and the lone pyramid would hang far from the column of Root. In that
// case, the offset collapses to the minimum half-slot, back over the bloodline
// child.
function ancestorShift(
  kidSex: string | null | undefined,
  kidDepth: number,
  levels: number,
  siblingEmpty: boolean
) {
  const remainingAbove = Math.max(1, levels - kidDepth);
  const magnitude = siblingEmpty ? 0.5 : (2 ** remainingAbove - 1) / 2;
  return kidSex === 'F' ? magnitude : -magnitude;
}
