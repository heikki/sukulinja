// The packing of a sibship row: from extents to the kid pivots from left to
// right, in slot units. The extent of each slot includes implicit half-gap
// padding. Adjacent slots share their padding. So the gap between kids comes
// automatically, without an explicit gap term here.

import type { Extents } from './nodes/layout-node';

export interface Sibship {
  // The pivots in the packed frame: positions[0] = extents[0].left (not 0).
  readonly positions: readonly number[];
  readonly totalWidth: number;
  // The midpoint between the first and last pivots: the natural anchor of the
  // Bar.
  readonly barMid: number;
  // The pivots, with a shift that puts the Bar midpoint at anchorX.
  kidXs(anchorX: number): number[];
}

export function buildSibship(extents: readonly Extents[]): Sibship {
  if (extents.length === 0) {
    return {
      positions: [],
      totalWidth: 0,
      barMid: 0,
      kidXs: () => []
    };
  }
  const positions: number[] = [];
  let cursor = 0;
  for (const e of extents) {
    cursor += e.left;
    positions.push(cursor);
    cursor += e.right;
  }
  const barMid = (positions[0]! + positions[positions.length - 1]!) / 2;
  return {
    positions,
    totalWidth: cursor,
    barMid,
    kidXs(anchorX: number) {
      return positions.map((p) => p - barMid + anchorX);
    }
  };
}
