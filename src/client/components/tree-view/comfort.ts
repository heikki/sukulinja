// The area where the chart must keep Root visible, from its boxes.

import type { FamilyRow } from '@/common/types';

import { otherSpouseOf } from './build/indices';
import type { Box, Extents } from './emit';
import { card, dims } from './renderer';
import type { Comfort } from './viewport';

function boundsOf(boxes: Box[]): Extents {
  const xs = boxes.map((b) => b.pos.x);
  const ys = boxes.map((b) => b.pos.y);
  return {
    min: {
      x: Math.min(...xs) - card.boxW / 2,
      y: Math.min(...ys) - card.boxH / 2
    },
    max: {
      x: Math.max(...xs) + card.boxW / 2,
      y: Math.max(...ys) + card.boxH / 2
    }
  };
}

// The comfort region: the Root row and the Parent row (or only the row of
// Root), from the boxes of the chart. Its cores, most preferred first: Root and
// their spouses with every descendant below, then only Root and their spouses.
// Root is at chart y = 0.
export function comfortOf(
  boxes: Box[],
  coreIds: ReadonlySet<number>
): Comfort | null {
  const rowPitch = card.boxH + dims.gapY;
  const rows = boxes.filter((b) => b.pos.y <= 0 && b.pos.y >= -rowPitch);
  if (rows.length === 0) return null;
  const region = boundsOf(rows);
  const couple = rows.filter((b) => b.pos.y === 0 && coreIds.has(b.personId));
  if (couple.length === 0) return { region, cores: [region] };
  const family = [...couple, ...boxes.filter((b) => b.pos.y > 0)];
  return { region, cores: [boundsOf(family), boundsOf(couple)] };
}

// Root and every spouse of their spouse Families.
export function coreIds(rootId: number, spouseFams: FamilyRow[]) {
  const ids = new Set([rootId]);
  for (const fam of spouseFams) {
    const spouse = otherSpouseOf(fam, rootId);
    if (spouse !== null) ids.add(spouse);
  }
  return ids;
}
