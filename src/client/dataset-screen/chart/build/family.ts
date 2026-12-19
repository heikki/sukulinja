// The construction of a FamilyNode, in two modes:
//   buildCenteredFamily: this node owns both adults, with the Tie at
//     tieXLocal. The chart-root parent FN and the childhood Families of
//     ancestors use it.
//   buildAnchoredFamily: one adult (anchorId) is at localX=0, and the
//     spouse fans to placement.xSpouse. The marriages of Root, the
//     descendant marriages and the parent-row Step-fam fan use it.

import { otherSpouseOf } from '@/shared/families';
import type { FamilyRow } from '@/shared/types';

import { isPersonKnown, spouseSide } from './indices';
import type { LayoutIndices } from './indices';
import { FamilyNode } from './nodes/family-node';
import type {
  AdultSlot,
  ChildAnchor,
  PersonSlot,
  TieKind
} from './nodes/family-node';
import { PersonNode } from './nodes/person-node';
import { buildSibship } from './sibship';
import type { Sibship } from './sibship';

export interface SpousePlacement {
  xSpouse: number;
  childAnchor: ChildAnchor;
  tieKind: TieKind;
}

interface CenteredFamilyArgs {
  famId: number;
  husband: PersonNode | null;
  wife: PersonNode | null;
  kids: readonly PersonSlot[];
  tieXLocal?: number;
  // The distance between the two adults, in slot units (see couplePitch).
  couplePitch: number;
  // The family-local X for the box and Drop of a lone parent. The default is 0,
  // the column of the bloodline kid. The chart-root parent row gives the
  // midpoint of the Root sibship. So a single parent is at the centre of the
  // Bar, as a Couple is.
  loneDropXLocal?: number;
}

export function buildCenteredFamily(args: CenteredFamilyArgs) {
  const tieXLocal = args.tieXLocal ?? 0;
  const bothPresent = args.husband !== null && args.wife !== null;
  let husband: AdultSlot;
  let wife: AdultSlot;
  let childAnchor: ChildAnchor;
  if (bothPresent) {
    husband = ownedSlot(args.husband!, tieXLocal - args.couplePitch / 2);
    wife = ownedSlot(args.wife!, tieXLocal + args.couplePitch / 2);
    childAnchor = { x: tieXLocal, kind: 'tie-midpoint' };
  } else {
    // A lone parent: the Drop starts at the bottom of the box of the present
    // adult. So the sibship Bar aligns vertically with their column
    // (loneDropXLocal, default 0).
    const dropX = args.loneDropXLocal ?? 0;
    husband = args.husband === null ? null : ownedSlot(args.husband, dropX);
    wife = args.wife === null ? null : ownedSlot(args.wife, dropX);
    childAnchor = {
      x: dropX,
      kind:
        args.husband !== null || args.wife !== null
          ? 'box-bottom'
          : 'tie-midpoint'
    };
  }
  return new FamilyNode({
    famId: args.famId,
    husband,
    wife,
    kids: args.kids,
    childAnchor,
    tieKind: 'centered'
  });
}

function ownedSlot(node: PersonNode, localX: number): PersonSlot {
  return { node, personId: node.personId, localX };
}

interface AnchoredFamilyArgs {
  anchorId: number;
  fam: FamilyRow;
  kidNodes: readonly PersonNode[];
  placement: SpousePlacement;
  ix: LayoutIndices;
  // A packed sibship, when the caller measured it first for the size of the
  // row.
  packed?: Sibship;
}

export function buildAnchoredFamily(args: AnchoredFamilyArgs) {
  const anchorIsHusband = args.fam.husband_id === args.anchorId;
  const otherId = otherSpouseOf(args.fam, args.anchorId);
  // The anchor adult. Its PersonNode is upstream, so the slot has only a
  // position.
  const anchorAdult: PersonSlot = {
    node: null,
    personId: args.anchorId,
    localX: 0
  };
  const spouseAdult = resolveSpouseSlot(
    otherId,
    args.placement.xSpouse,
    args.ix
  );
  // A primary marriage with no spouse to draw is a lone parent (GLOSSARY.md
  // "Child anchor"). The Drop starts at the box of the anchor, and the kids are
  // centred under it. They do not hang from the midpoint of a missing Tie.
  const noSpouseBox = spouseAdult === null || spouseAdult.node === null;
  const childAnchor: ChildAnchor =
    noSpouseBox && args.placement.childAnchor.kind === 'tie-midpoint'
      ? { x: 0, kind: 'box-bottom' }
      : args.placement.childAnchor;

  const packed =
    args.packed ?? buildSibship(args.kidNodes.map((k) => k.extents));
  const kidXs = packed.kidXs(
    stackedKidX(args, anchorIsHusband, childAnchor) ?? childAnchor.x
  );
  const kids: PersonSlot[] = args.kidNodes.map((node, i) =>
    ownedSlot(node, kidXs[i]!)
  );

  return new FamilyNode({
    famId: args.fam.id,
    husband: anchorIsHusband ? anchorAdult : spouseAdult,
    wife: anchorIsHusband ? spouseAdult : anchorAdult,
    kids,
    childAnchor,
    tieKind: args.placement.tieKind
  });
}

// One kid with a shown spouse stands directly under one parent, not under the
// Tie (ADR-0049). A kid with no shown spouse stays under the Tie. A husband stands under the father, and a wife stands under the
// mother. So the Couple of the kid is directly under the Couple of the parents.
// A line of descent then stacks in the width of one Couple. The Drop still
// starts at the Tie, and the Bar bends to the Leg of the kid.
function stackedKidX(
  args: AnchoredFamilyArgs,
  anchorIsHusband: boolean,
  childAnchor: ChildAnchor
): number | null {
  if (args.kidNodes.length !== 1) return null;
  if (childAnchor.kind !== 'tie-midpoint') return null;
  const kid = args.kidNodes[0]!;
  if (!hasShownSpouse(kid)) return null;
  const kidIsHusband = spouseSide(kid.personId, args.ix) === 1;
  return kidIsHusband === anchorIsHusband ? 0 : args.placement.xSpouse;
}

// A person has a shown spouse when one of their marriages draws a box for the
// spouse. The slot of the person has no PersonNode there, so the spouse slot
// gives the only one.
export function hasShownSpouse(person: PersonNode) {
  return person.marriages.some(
    (fam) =>
      fam !== null && (fam.husband?.node ?? fam.wife?.node ?? null) !== null
  );
}

// The spouse side. No upstream PersonNode exists. A known spouse becomes a bare
// PersonNode, so a box draws. Else the slot keeps only a position.
function resolveSpouseSlot(
  spouseId: number | null,
  localX: number,
  ix: LayoutIndices
): AdultSlot {
  if (spouseId === null) return null;
  if (isPersonKnown(spouseId, ix)) {
    return ownedSlot(new PersonNode(spouseId, null, [], null), localX);
  }
  return { node: null, personId: spouseId, localX };
}
