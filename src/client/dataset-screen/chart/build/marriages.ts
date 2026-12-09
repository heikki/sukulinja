// The marriages of a person and the descendants below them. Root, the
// Siblings of Root and the Descendants use them. With Cousins on, the
// Aunts/Uncles use them too.

import { buildAnchoredFamily } from './family';
import type { SpousePlacement } from './family';
import {
  couplePitch,
  isMeaningfulSpouseFam,
  presentChildren,
  spouseSide
} from './indices';
import type { LayoutIndices } from './indices';
import type { FamilyNode } from './nodes/family-node';
import { PersonNode } from './nodes/person-node';
import { buildSibship } from './sibship';
import type { Sibship } from './sibship';

// The active marriage, the most recent, gets the primary placement. Earlier
// marriages fan outward in fanDir, with the accumulated outerEdge.
export function buildOwnedMarriages(
  personId: number,
  depth: number,
  includeChildren: boolean,
  ix: LayoutIndices,
  // True when the kids get no marriages of their own. The cousins of Root use
  // it.
  bareKids = false
): { marriages: ReadonlyArray<FamilyNode | null>; activeIdx: number | null } {
  const fams = meaningfulSpouseFams(personId, ix);
  if (fams.length === 0) return { marriages: [], activeIdx: null };

  const fanDir = spouseSide(personId, ix);
  const activeIdx = fams.length - 1;
  const marriages: Array<FamilyNode | null> = Array.from(
    { length: fams.length },
    () => null
  );
  const kidDepth = depth + 1;
  const grandkidsIncluded = kidDepth < ix.levels;

  let outerEdge = 0.5;
  for (let off = 0; off < fams.length; off += 1) {
    const i = activeIdx - off;
    const fam = fams[i]!;
    const kidNodes: PersonNode[] = includeChildren
      ? presentChildren(fam, ix).map((cid) => {
          if (bareKids) return new PersonNode(cid, null, [], null);
          const grandkids = buildOwnedMarriages(
            cid,
            kidDepth,
            grandkidsIncluded,
            ix
          );
          return new PersonNode(
            cid,
            null,
            grandkids.marriages,
            grandkids.activeIdx
          );
        })
      : [];
    const packed = buildSibship(kidNodes.map((k) => k.extents));
    const placement =
      off === 0
        ? primaryPlacement(fanDir, ix)
        : nonPrimaryPlacement(fanDir, outerEdge, packed);
    const familyNode = buildAnchoredFamily({
      anchorId: personId,
      fam,
      kidNodes,
      placement,
      ix,
      packed
    });
    marriages[i] = familyNode;
    outerEdge = Math.max(
      outerEdge,
      fanDir === 1 ? familyNode.extents.right : familyNode.extents.left
    );
  }
  return { marriages, activeIdx };
}

function meaningfulSpouseFams(personId: number, ix: LayoutIndices) {
  const fams = ix.spouseFamsByPerson.get(personId) ?? [];
  return fams.filter((f) => isMeaningfulSpouseFam(f, personId, ix));
}

function primaryPlacement(fanDir: 1 | -1, ix: LayoutIndices): SpousePlacement {
  // The primary spouse is one couple-pitch from the anchor.
  const xSpouse = fanDir * couplePitch(ix);
  return {
    xSpouse,
    childAnchor: { x: xSpouse / 2, kind: 'tie-midpoint' },
    tieKind: 'centered'
  };
}

function nonPrimaryPlacement(
  fanDir: 1 | -1,
  outerEdge: number,
  packed: Sibship
): SpousePlacement {
  const sibInner =
    fanDir === 1 ? packed.barMid : packed.totalWidth - packed.barMid;
  const innerClear = Math.max(0.5, sibInner);
  // There is no explicit gap. Slot footprints include half-gap padding on each
  // side. So outerEdge is already half a gap past the edge of the previous box.
  // innerClear includes the half-gap of the new spouse on its inner side.
  const xSpouse = fanDir * (outerEdge + innerClear);
  return {
    xSpouse,
    childAnchor: { x: xSpouse, kind: 'box-bottom' },
    tieKind: fanDir === 1 ? 'nonprimary-right' : 'nonprimary-left'
  };
}
