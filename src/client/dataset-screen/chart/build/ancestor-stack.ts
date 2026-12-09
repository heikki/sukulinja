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
  // The side of the spouse of kidId in the Couple that this stack is over: 1
  // when kidId is the husband there, -1 when kidId is the wife.
  kidSpouseSide: 1 | -1,
  // True when the spouse of kidId in this couple has no bloodline ancestry.
  // Then nothing needs the width of a pyramid shift, and the parent Couple
  // stands over the Couple of kidId (see ancestorShift).
  siblingEmpty: boolean
): FamilyNode | null {
  if (kidDepth >= ix.levels) return null;
  const fam = ix.parentFamByPerson.get(kidId);
  if (fam === undefined) return null;

  // ancestorLevels keeps the pyramid compact when the ancestry is less deep
  // than the slider. buildChart sets it from the actual depth.
  const effectiveLevels = ix.ancestorLevels ?? ix.levels;
  const pitch = couplePitch(ix);
  const tieXLocal = ancestorShift(
    kidSpouseSide,
    kidDepth,
    effectiveLevels,
    siblingEmpty,
    pitch
  );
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
    1,
    !wifeHasAnc
  );
  const wifeNode = buildAncestorPerson(
    fam.wife_id,
    kidDepth + 1,
    wifeChartX,
    ix,
    -1,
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
  spouseSideHere: 1 | -1,
  siblingEmpty: boolean
): PersonNode | null {
  if (!isPersonKnown(personId, ix)) return null;
  const kid: PersonSlot = { node: null, personId, localX: 0 };
  const childhood = buildAncestorStack(
    personId,
    depth,
    chartX,
    [kid],
    ix,
    spouseSideHere,
    siblingEmpty
  );
  return new PersonNode(personId, childhood, [], null);
}

// ADR-0001: a signed slot offset. Its magnitude is (2^remainingAbove − 1) / 2.
// Its sign comes from the side of the kid in the Couple over which this stack
// stands: a husband → left, a wife → right. That magnitude gives space for a balanced subtree on the
// opposite side.
//
// When the sibling ancestry is empty, nothing needs that space. Then the parent
// Couple stands directly over the Couple of the kid (ADR-0049). The father is
// over a husband, and the mother is over a wife. So a line of Couples stacks
// in the width of one Couple.
function ancestorShift(
  kidSpouseSide: 1 | -1,
  kidDepth: number,
  levels: number,
  siblingEmpty: boolean,
  pitch: number
) {
  if (siblingEmpty) return (kidSpouseSide * pitch) / 2;
  const remainingAbove = Math.max(1, levels - kidDepth);
  const magnitude = (2 ** remainingAbove - 1) / 2;
  return -kidSpouseSide * magnitude;
}
