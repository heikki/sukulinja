// LayoutNode is the abstract base of the layout tree. The concrete nodes are
// PersonNode (one person box) and FamilyNode (one Couple Tie and sibship). Each
// LayoutNode has its own `offset` relative to its parent. The parent sets it
// during the construction. Extents go up the tree through the `extents` getter,
// which combines the extents of the children with `selfHalfWidth`. The emit
// pass (see build/emit.ts) uses the tree. It walks one time and makes a flat
// EmitOutput by ID for the render.

// The structural offset between nodes of the layout tree, in slot units on both
// axes. x is a float, because sibship packing gives sub-slot positions. y is an
// integer count of generations. The emit seam changes them to pixels.
interface LayoutOffset {
  x: number;
  y: number;
}

// The horizontal reach of a layout subtree from its pivot, in slot units. Slot
// footprints include an implicit half-gap padding (see GLOSSARY.md).
export interface Extents {
  left: number;
  right: number;
}

export abstract class LayoutNode {
  // The position relative to the parent of this node, in slot units on both
  // axes (see LayoutOffset). FamilyNodes place owned PersonNodes at the localX
  // of the slot, with y = 0 (adults) or y = 1 (kids). PersonNodes place their
  // childhoodFamily at y = −1 and their marriages at y = 0.
  offset: LayoutOffset = { x: 0, y: 0 };

  abstract readonly children: readonly LayoutNode[];

  // The reach of the own box of this node from its pivot.
  abstract readonly selfHalfWidth: number;

  private cachedExtents: Extents | null = null;
  get extents(): Extents {
    if (this.cachedExtents !== null) return this.cachedExtents;
    let left = this.selfHalfWidth;
    let right = this.selfHalfWidth;
    for (const c of this.children) {
      left = Math.max(left, c.extents.left - c.offset.x);
      right = Math.max(right, c.offset.x + c.extents.right);
    }
    this.cachedExtents = { left, right };
    return this.cachedExtents;
  }

  // Call this when the children change after the construction. Else the cached
  // extents would show the old children.
  protected invalidateExtents() {
    this.cachedExtents = null;
  }
}
