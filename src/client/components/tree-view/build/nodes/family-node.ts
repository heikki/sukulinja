// FamilyNode: one Couple Tie and one sibship (Drop, Bar and Legs). The member
// boxes belong to PersonNodes, not to this node. A slot with its PersonNode in
// an upstream node, or with no PersonNode (for example, an unknown spouse), has
// node=null. It gives only its position to the line geometry.
//
// The builder sets the pivot, not the class:
//   - 2 owned adults: pivot at Tie midpoint
//   - 1 anchor adult + 1 owned adult: pivot at the anchor adult
//   - 1 owned adult (lone parent): pivot at that adult

import { LayoutNode } from './layout-node';
import type { PersonNode } from './person-node';

// The position of a person in the frame of this family. `node` is not null when
// this FamilyNode owns the PersonNode and places it as a child during the
// construction. It is null when the PersonNode is in an upstream node or does
// not exist. `personId` always has a value, for line keys and for lookups
// without `node`. When `node` is not null, it must equal `node.personId`.
export interface PersonSlot {
  node: PersonNode | null;
  personId: number;
  localX: number;
}

// The adult slot. Null means no adult (a lone parent).
export type AdultSlot = PersonSlot | null;

// The semantic position of the Couple Tie of a FamilyNode. emit changes it to a
// y.
//   centered          → primary marriages and the chart-root parent FN
//   nonprimary-left   → non-primary marriage fanning to the left side
//   nonprimary-right  → non-primary marriage fanning to the right side
export type TieKind = 'centered' | 'nonprimary-left' | 'nonprimary-right';

// The semantic position of the Child anchor (see GLOSSARY.md). The kind gives
// y. x is the local pivot of the Drop.
//   tie-midpoint  → Couple Tie midpoint (primary / centered marriages)
//   box-bottom    → bottom edge of the box of an adult (non-primary, lone parent)
export interface ChildAnchor {
  x: number;
  kind: 'tie-midpoint' | 'box-bottom';
}

// Returns the owned PersonNode, after it sets its offset. It returns null when
// the slot is empty or its PersonNode is upstream.
function placeOwned(slot: PersonSlot | null, y: number) {
  if (slot === null) return null;
  const { node, localX } = slot;
  if (node === null) return null;
  node.offset = { x: localX, y };
  return node;
}

interface FamilyNodeArgs {
  famId: number;
  husband: AdultSlot;
  wife: AdultSlot;
  kids: readonly PersonSlot[];
  // The semantic position of the Couple Tie. emit changes it to a pixel y.
  tieKind: TieKind;
  // The start of the sibship Drop in the local frame.
  childAnchor: ChildAnchor;
}

export class FamilyNode extends LayoutNode {
  readonly selfHalfWidth = 0;
  readonly children: readonly LayoutNode[];
  readonly famId: number;
  readonly husband: AdultSlot;
  readonly wife: AdultSlot;
  readonly kids: readonly PersonSlot[];
  readonly tieKind: TieKind;
  readonly childAnchor: ChildAnchor;

  constructor(args: FamilyNodeArgs) {
    super();
    this.famId = args.famId;
    this.husband = args.husband;
    this.wife = args.wife;
    this.kids = args.kids;
    this.tieKind = args.tieKind;
    this.childAnchor = args.childAnchor;
    const children: LayoutNode[] = [];
    for (const adult of [args.husband, args.wife]) {
      const node = placeOwned(adult, 0);
      if (node !== null) children.push(node);
    }
    for (const kid of args.kids) {
      const node = placeOwned(kid, 1);
      if (node !== null) children.push(node);
    }
    this.children = children;
  }
}
