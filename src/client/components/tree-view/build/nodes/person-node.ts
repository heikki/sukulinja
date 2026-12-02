// PersonNode: exactly one person. The recursion through the chart occurs here.
// `childhoodFamily`, the Family where this person is a child, goes above. Each
// entry in `marriages` that is not null, a Family where this person is a
// spouse, goes below.
//
// The marriages are in chronological order. `activeMarriageIndex` marks the
// marriage with the "primary couple" style: the marriage next to this person in
// the chart. A `null` entry at the active slot means that an outer FamilyNode
// owns the active marriage. This is the bloodline-ancestor case: Fa.marriages
// has a null at the bloodline slot, because the bloodline FamilyNode is in the
// parent FamilyNode above. The roles:
//
//   - root:     marriages = [...all, primary at the last slot], activeIdx = last
//   - sibling:  marriages = [primary],                          activeIdx = 0
//   - ancestor: marriages = [...stepFams, null at bloodline,...] (chronological),
//               activeIdx = bloodline position in spouseFams
//   - bare:     marriages = [], activeIdx = null
//
// `childhoodFamily` has a setter, because the build goes from the bottom up.
// For example, root-person builds the root PersonNode without its childhood.
// Then the parent-row builder can read its downward extents, and sets the
// parent FN through the setter.

import type { FamilyNode } from './family-node';
import { LayoutNode } from './layout-node';

export class PersonNode extends LayoutNode {
  readonly selfHalfWidth = 0.5;

  private _childhoodFamily: FamilyNode | null = null;

  constructor(
    readonly personId: number,
    childhoodFamily: FamilyNode | null,
    readonly marriages: ReadonlyArray<FamilyNode | null>,
    readonly activeMarriageIndex: number | null
  ) {
    super();
    if (childhoodFamily !== null) {
      this.childhoodFamily = childhoodFamily;
    }
  }

  get childhoodFamily(): FamilyNode | null {
    return this._childhoodFamily;
  }

  set childhoodFamily(fn: FamilyNode | null) {
    const next = fn;
    if (next !== null) {
      next.offset = { x: 0, y: -1 };
    }
    this._childhoodFamily = next;
    this.invalidateExtents();
  }

  get children(): readonly LayoutNode[] {
    const out: LayoutNode[] = [];
    for (const m of this.marriages) {
      if (m !== null) out.push(m);
    }
    if (this._childhoodFamily !== null) out.push(this._childhoodFamily);
    return out;
  }
}
