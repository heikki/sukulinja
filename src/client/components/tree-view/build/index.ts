// The entry of the layout pipeline. Root is at chart (0, 0). emit walks the
// tree one time and makes a flat EmitOutput.

import { emitLayout } from '../emit';
import type { Dims } from '../emit';
import { isPersonKnown } from './indices';
import type { LayoutIndices } from './indices';
import { buildRootPerson } from './root-person';

export function buildChart(rootId: number, ix: LayoutIndices, dims: Dims) {
  if (!ix.persons.has(rootId)) return null;
  const effectiveIx: LayoutIndices = {
    ...ix,
    ancestorLevels: actualMaxAncestorDepth(rootId, ix.levels, ix),
    couplePitch: (dims.boxW + dims.coupleGap) / (dims.boxW + dims.gapX)
  };
  const root = buildRootPerson(rootId, effectiveIx);
  return emitLayout(root, { x: 0, y: 0 }, dims);
}

// A row counts only when the parent family has at least one known adult. This
// is the same as the render rule of buildAncestorStack: a couple with two
// unknown adults returns null and uses no row.
function actualMaxAncestorDepth(
  personId: number,
  maxAllowed: number,
  ix: LayoutIndices
): number {
  if (maxAllowed <= 0) return 0;
  const fam = ix.parentFamByPerson.get(personId);
  if (fam === undefined) return 0;
  const fatherId = isPersonKnown(fam.husband_id, ix) ? fam.husband_id : null;
  const motherId = isPersonKnown(fam.wife_id, ix) ? fam.wife_id : null;
  if (fatherId === null && motherId === null) return 0;
  const fatherDepth =
    fatherId !== null
      ? actualMaxAncestorDepth(fatherId, maxAllowed - 1, ix)
      : 0;
  const motherDepth =
    motherId !== null
      ? actualMaxAncestorDepth(motherId, maxAllowed - 1, ix)
      : 0;
  return 1 + Math.max(fatherDepth, motherDepth);
}
