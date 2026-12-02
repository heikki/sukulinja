// The PersonNode of Root, the top of the layout tree, and its downward subtree.

import type { FamilyRow } from '@/common/types';

import { buildAnchoredFamily } from './family';
import type { SpousePlacement } from './family';
import {
  couplePitch,
  hasKnownAncestry,
  isMeaningfulSpouseFam,
  presentChildren
} from './indices';
import type { LayoutIndices } from './indices';
import type { FamilyNode } from './nodes/family-node';
import { PersonNode } from './nodes/person-node';
import { buildParentRow } from './parent-row';
import { buildSibship } from './sibship';
import type { Sibship } from './sibship';

export function buildRootPerson(rootId: number, ix: LayoutIndices): PersonNode {
  const downward = buildOwnedMarriages(rootId, 0, ix.levels >= 1, ix);
  const root = new PersonNode(
    rootId,
    null,
    downward.marriages,
    downward.activeIdx
  );

  const parentFam = ix.parentFamByPerson.get(rootId);
  if (parentFam === undefined || ix.levels < 1) return root;

  const sibIds = presentChildren(parentFam, ix);
  // A parent Family with no known parent and no Sibling has nothing to draw.
  if (!hasKnownAncestry(rootId, ix) && sibIds.length <= 1) return root;
  const siblings = sibIds
    .filter((id) => id !== rootId)
    .map((id) => buildSibling(id, ix));

  // childhoodFamily is still null here. So root.extents gives only the downward
  // subtree, which parent-row needs for the sibship packing.
  root.childhoodFamily = buildParentRow(root, siblings, ix);
  return root;
}

// Only the first spouseFam, with no kids, as GLOSSARY.md "Spouse" says.
function buildSibling(personId: number, ix: LayoutIndices): PersonNode {
  const fams = meaningfulSpouseFams(personId, ix);
  if (fams.length === 0) return new PersonNode(personId, null, [], null);
  const fanDir = fanDirOfPerson(personId, fams, ix);
  const familyNode = buildAnchoredFamily({
    anchorId: personId,
    fam: fams[0]!,
    kidNodes: [],
    placement: primaryPlacement(fanDir, ix),
    ix
  });
  return new PersonNode(personId, null, [familyNode], 0);
}

// The active marriage, the most recent, gets the primary placement. Earlier
// marriages fan outward in fanDir, with the accumulated outerEdge.
function buildOwnedMarriages(
  personId: number,
  depth: number,
  includeChildren: boolean,
  ix: LayoutIndices
): { marriages: ReadonlyArray<FamilyNode | null>; activeIdx: number | null } {
  const fams = meaningfulSpouseFams(personId, ix);
  if (fams.length === 0) return { marriages: [], activeIdx: null };

  const fanDir = fanDirOfPerson(personId, fams, ix);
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

function fanDirOfPerson(
  personId: number,
  fams: readonly FamilyRow[],
  ix: LayoutIndices
): 1 | -1 {
  if (fams.some((f) => f.husband_id === personId)) return 1;
  if (fams.some((f) => f.wife_id === personId)) return -1;
  return ix.persons.get(personId)?.sex === 'M' ? 1 : -1;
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
