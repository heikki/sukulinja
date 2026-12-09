// The Parent row: the chart-root parent FN and the depth-1 lateral ring
// (ADR-0002). This is the Aunts/Uncles, the Step-fam fan, the Half-siblings and
// the BloodlineFootprint clearance.

import type { FamilyRow } from '@/shared/types';

import { ancestorAnchors, buildAncestorStack } from './ancestor-stack';
import {
  buildAnchoredFamily,
  buildCenteredFamily,
  hasShownSpouse
} from './family';
import type { SpousePlacement } from './family';
import {
  couplePitch,
  isMeaningfulSpouseFam,
  isPersonKnown,
  presentChildren,
  spouseSide
} from './indices';
import type { LayoutIndices } from './indices';
import { buildOwnedMarriages } from './marriages';
import type { FamilyNode, PersonSlot } from './nodes/family-node';
import type { Extents } from './nodes/layout-node';
import { PersonNode } from './nodes/person-node';
import { buildSibship } from './sibship';

export function buildParentRow(
  rootNode: PersonNode,
  siblingNodes: readonly PersonNode[],
  ix: LayoutIndices
): FamilyNode {
  const rootId = rootNode.personId;
  const parentFam = ix.parentFamByPerson.get(rootId);
  if (parentFam === undefined) {
    throw new Error(`buildParentRow: root ${rootId} has no parent family`);
  }

  const rootRow = packRootRow(parentFam, rootNode, siblingNodes, ix);
  // Puts the parent Tie and Drop at the centre of the Bar of the Root sibship,
  // not over the column of Root. Root stays at chart 0. The parents, and the
  // ancestor pyramids on them, move to the middle of the row.
  // A Root with no Sibling has the parent Couple directly over its own Couple
  // (ADR-0049). Every lone child of a line has the same.
  const sibCenter =
    rootRow.slots.length === 1
      ? stackedTieX(parentFam, rootNode, ix)
      : rootRow.packed.barMid + rootRow.rootShift;
  const footprint = computeBloodlineFootprint(
    parentFam,
    rootRow,
    sibCenter,
    ix
  );

  // The anchors of the parent Couples of the Father and the Mother come from
  // the real shape of each pyramid (ADR-0050).
  const fatherId = isPersonKnown(parentFam.husband_id, ix)
    ? parentFam.husband_id
    : null;
  const motherId = isPersonKnown(parentFam.wife_id, ix)
    ? parentFam.wife_id
    : null;
  const anchors = ancestorAnchors(fatherId, motherId, 1, ix);

  const fatherNode = buildAncestorPersonAtParentRow(
    fatherId,
    parentFam,
    footprint,
    'left',
    ix,
    anchors.husband
  );
  const motherNode = buildAncestorPersonAtParentRow(
    motherId,
    parentFam,
    footprint,
    'right',
    ix,
    anchors.wife
  );

  return buildCenteredFamily({
    famId: parentFam.id,
    husband: fatherNode,
    wife: motherNode,
    kids: rootRow.slots,
    tieXLocal: sibCenter,
    loneDropXLocal: sibCenter,
    couplePitch: couplePitch(ix)
  });
}

// The father stands over a Root that is a husband, and the mother stands over a
// Root that is a wife. A Root with no shown spouse stays under the Tie. A lone
// parent stands over Root.
function stackedTieX(
  parentFam: FamilyRow,
  rootNode: PersonNode,
  ix: LayoutIndices
) {
  const bothPresent =
    isPersonKnown(parentFam.husband_id, ix) &&
    isPersonKnown(parentFam.wife_id, ix);
  if (!bothPresent || !hasShownSpouse(rootNode)) return 0;
  return (spouseSide(rootNode.personId, ix) * couplePitch(ix)) / 2;
}

// Birth-order packing, with a shift that puts Root at family-local 0.
function packRootRow(
  parentFam: FamilyRow,
  rootNode: PersonNode,
  siblingNodes: readonly PersonNode[],
  ix: LayoutIndices
) {
  const rootId = rootNode.personId;
  const sibIds = presentChildren(parentFam, ix);
  const siblingsById = new Map<number, PersonNode>();
  for (const s of siblingNodes) siblingsById.set(s.personId, s);

  const extents: Extents[] = sibIds.map((id) =>
    id === rootId ? rootNode.extents : siblingsById.get(id)!.extents
  );
  const packed = buildSibship(extents);
  const rootShift = -packed.positions[sibIds.indexOf(rootId)]!;
  const slots: PersonSlot[] = sibIds.map((id, i) => {
    const localX = packed.positions[i]! + rootShift;
    if (id === rootId) return { node: null, personId: id, localX };
    const node = siblingsById.get(id)!;
    return { node, personId: id, localX };
  });
  return { slots, packed, rootShift };
}

// ─────────────────────────────────────────────────────────────────────────
// Bloodline footprint
// ─────────────────────────────────────────────────────────────────────────

// The chart X of Fa and Mo, and the leftmost and rightmost reach of the root
// row sibship, the Fa box and the Mo box. The Aunts/Uncles and the Step-fam
// fans must clear the outer edges. Root stays at chart X = 0.
class BloodlineFootprint {
  constructor(
    private readonly fatherChartX: number,
    private readonly motherChartX: number,
    private readonly bloodlineEdges: Extents
  ) {}

  parentChartX(side: 'left' | 'right') {
    return side === 'left' ? this.fatherChartX : this.motherChartX;
  }

  outerEdge(side: 'left' | 'right') {
    return this.bloodlineEdges[side];
  }
}

function computeBloodlineFootprint(
  parentFam: FamilyRow,
  rootRow: ReturnType<typeof packRootRow>,
  sibCenter: number,
  ix: LayoutIndices
): BloodlineFootprint {
  const fatherPresent = isPersonKnown(parentFam.husband_id, ix);
  const motherPresent = isPersonKnown(parentFam.wife_id, ix);
  // Two parents are one couple-pitch apart, one on each side of the sibship
  // midpoint. A lone parent is on the midpoint.
  const sep = fatherPresent && motherPresent ? couplePitch(ix) : 0;
  const fatherChartX = sibCenter - sep / 2;
  const motherChartX = sibCenter + sep / 2;

  const rootSibshipEdges: Extents = {
    left: rootRow.rootShift,
    right: rootRow.packed.totalWidth + rootRow.rootShift
  };
  const parentCoupleEdges: Extents = {
    left: fatherPresent ? fatherChartX - 0.5 : Infinity,
    right: motherPresent ? motherChartX + 0.5 : -Infinity
  };
  return new BloodlineFootprint(fatherChartX, motherChartX, {
    left: Math.min(rootSibshipEdges.left, parentCoupleEdges.left),
    right: Math.max(rootSibshipEdges.right, parentCoupleEdges.right)
  });
}

// ─────────────────────────────────────────────────────────────────────────
// Fa / Mo PersonNode at Parent row
// ─────────────────────────────────────────────────────────────────────────

function buildAncestorPersonAtParentRow(
  personId: number | null,
  parentFam: FamilyRow,
  footprint: BloodlineFootprint,
  side: 'left' | 'right',
  ix: LayoutIndices,
  anchorXLocal: number
): PersonNode | null {
  if (personId === null) return null;
  const ancestorChartX = footprint.parentChartX(side);
  const stepFamSpacer = computeAuntShift(
    personId,
    parentFam.id,
    footprint,
    side,
    ix
  );
  const gpFam = ix.parentFamByPerson.get(personId);
  const childhood =
    gpFam === undefined
      ? null
      : buildAncestorStack(
          personId,
          1,
          ancestorChartX,
          buildChildhoodKids(personId, gpFam, side, stepFamSpacer, ix),
          ix,
          anchorXLocal
        );
  const stepFams = buildStepFamFan(personId, parentFam.id, footprint, side, ix);
  return new PersonNode(
    personId,
    childhood,
    stepFams.marriages,
    stepFams.bloodlineIdx
  );
}

// The Aunts/Uncles must clear the outer edge of the footprint and the space of
// the Step-fam fan. The root row can reach past the box of the parent,
// especially with descendants.
function computeAuntShift(
  parentId: number,
  bloodlineFamId: number,
  footprint: BloodlineFootprint,
  side: 'left' | 'right',
  ix: LayoutIndices
): number {
  const stepFams = measureStepFamsExtent(parentId, bloodlineFamId, ix);
  const parentChartX = footprint.parentChartX(side);
  const outerEdge = footprint.outerEdge(side);
  // The edge of the box of the parent on `side` is half a slot outside
  // parentChartX.
  const extentPastBox =
    side === 'left'
      ? Math.max(0, parentChartX - 0.5 - outerEdge)
      : Math.max(0, outerEdge - (parentChartX + 0.5));
  return extentPastBox + stepFams;
}

// The bloodline kid is at the inner end. The Aunts/Uncles fan outward in birth
// order, past the space of the step-fams. So the step-spouses and the
// Half-siblings of Root fit between the bloodline parent and the Aunts/Uncles.
// See GLOSSARY.md.
function buildChildhoodKids(
  bloodlineId: number,
  gpFam: FamilyRow,
  side: 'left' | 'right',
  stepFamSpacer: number,
  ix: LayoutIndices
): PersonSlot[] {
  const bloodlineSlot: PersonSlot = {
    node: null,
    personId: bloodlineId,
    localX: 0
  };
  const sibIds = presentChildren(gpFam, ix);
  const auntIds = sibIds.filter((sid) => sid !== bloodlineId);
  if (auntIds.length === 0) return [bloodlineSlot];

  const auntNodes = auntIds.map((sid) => buildAunt(sid, ix));
  const fanLeft = side === 'left';
  // `null` is the bloodline slot. It renders upstream, but the packing still
  // counts its width.
  const ordered: Array<PersonNode | null> = fanLeft
    ? [...auntNodes, null]
    : [null, ...auntNodes];
  const extents: Extents[] = ordered.map((b) =>
    b === null ? { left: 0.5, right: 0.5 } : b.extents
  );
  const packed = buildSibship(extents);
  const bloodlineIdx = fanLeft ? ordered.length - 1 : 0;
  const shift = -packed.positions[bloodlineIdx]!;
  const auntShift = stepFamSpacer * (fanLeft ? -1 : 1);

  return ordered.map((node, i) => {
    if (node === null) return bloodlineSlot;
    return {
      node,
      personId: node.personId,
      localX: packed.positions[i]! + shift + auntShift
    };
  });
}

// With Cousins on, an Aunt or Uncle shows each marriage and the kids, the
// cousins of Root, on the Root row. The cousins show with no spouse.
function buildAunt(personId: number, ix: LayoutIndices) {
  if (ix.cousins !== true) return new PersonNode(personId, null, [], null);
  const downward = buildOwnedMarriages(personId, 1, true, ix, true);
  return new PersonNode(personId, null, downward.marriages, downward.activeIdx);
}

// ─────────────────────────────────────────────────────────────────────────
// Step-fam fan (ADR-0002 — depth-1 only)
// ─────────────────────────────────────────────────────────────────────────

function buildStepFamFan(
  personId: number,
  bloodlineFamId: number,
  footprint: BloodlineFootprint,
  side: 'left' | 'right',
  ix: LayoutIndices
) {
  const allFams = ix.spouseFamsByPerson.get(personId) ?? [];
  const bloodlineIdx = allFams.findIndex((f) => f.id === bloodlineFamId);
  if (bloodlineIdx === -1) {
    return { marriages: [], bloodlineIdx: -1 };
  }

  const marriages: Array<FamilyNode | null> = Array.from(
    { length: allFams.length },
    () => null
  );

  const parentChartX = footprint.parentChartX(side);
  let outer = footprint.outerEdge(side);
  for (const i of nonBloodlineFanOrder(allFams.length, bloodlineIdx)) {
    const fam = allFams[i]!;
    if (!isMeaningfulSpouseFam(fam, personId, ix)) continue;
    const built = buildSidedStepFam(
      personId,
      fam,
      side,
      parentChartX,
      outer,
      ix
    );
    marriages[i] = built.familyNode;
    outer = built.newOuter;
  }

  return { marriages, bloodlineIdx };
}

// The chronological neighbours of the bloodline marriage are closest to the
// parent. Marriages that are further away in time fan further out.
function nonBloodlineFanOrder(n: number, bloodlineIdx: number): number[] {
  const out: number[] = [];
  for (let step = 1; step < n; step += 1) {
    const post = bloodlineIdx + step;
    const pre = bloodlineIdx - step;
    if (post < n) out.push(post);
    if (pre >= 0) out.push(pre);
  }
  return out;
}

function buildSidedStepFam(
  personId: number,
  fam: FamilyRow,
  side: 'left' | 'right',
  parentChartX: number,
  outerEdge: number,
  ix: LayoutIndices
) {
  const halfSibIds = presentChildren(fam, ix);
  const kidNodes: PersonNode[] = halfSibIds.map(
    (cid) => new PersonNode(cid, null, [], null)
  );
  const halfSibExtents = stepFamSpouseExtents(kidNodes.length);

  // xSpouse is in the local frame of the parent PersonNode. The chart X of the
  // step-spouse is parentChartX + xSpouse. There is no explicit gap, because
  // adjacent slot footprints share their half-gap padding.
  const xSpouse =
    side === 'right'
      ? outerEdge - parentChartX + halfSibExtents.left
      : outerEdge - parentChartX - halfSibExtents.right;
  const newOuter =
    side === 'right'
      ? parentChartX + xSpouse + halfSibExtents.right
      : parentChartX + xSpouse - halfSibExtents.left;

  const placement: SpousePlacement = {
    xSpouse,
    childAnchor: { x: xSpouse, kind: 'box-bottom' },
    tieKind: side === 'right' ? 'nonprimary-right' : 'nonprimary-left'
  };

  const familyNode = buildAnchoredFamily({
    anchorId: personId,
    fam,
    kidNodes,
    placement,
    ix
  });
  return { familyNode, newOuter };
}

// The symmetric half-width in slot units. It is at least one box (1 slot), and
// wider when the half-sib row needs it. Each kid is a footprint of 1 slot.
function stepFamSpouseExtents(kidCount: number): Extents {
  const half = Math.max(0.5, kidCount / 2);
  return { left: half, right: half };
}

function measureStepFamsExtent(
  personId: number,
  bloodlineFamId: number,
  ix: LayoutIndices
): number {
  const allFams = ix.spouseFamsByPerson.get(personId) ?? [];
  let total = 0;
  for (const fam of allFams) {
    if (fam.id === bloodlineFamId) continue;
    if (!isMeaningfulSpouseFam(fam, personId, ix)) continue;
    const extents = stepFamSpouseExtents(presentChildren(fam, ix).length);
    // There is no added gap. Each step-fam gives a slot footprint with implicit
    // padding. Adjacent step-fams share their half-gap padding.
    total += extents.left + extents.right;
  }
  return total;
}
