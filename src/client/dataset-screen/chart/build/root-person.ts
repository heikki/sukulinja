import { hasKnownAncestry, presentChildren } from './indices';
import type { LayoutIndices } from './indices';
import { buildOwnedMarriages } from './marriages';
import { PersonNode } from './nodes/person-node';
import { buildParentRow } from './parent-row';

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

// A Sibling of Root shows each marriage and the descendants, down to the
// Generation limit, as Root does.
function buildSibling(personId: number, ix: LayoutIndices): PersonNode {
  const downward = buildOwnedMarriages(personId, 0, ix.levels >= 1, ix);
  return new PersonNode(personId, null, downward.marriages, downward.activeIdx);
}
