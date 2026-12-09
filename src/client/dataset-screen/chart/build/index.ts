// The entry of the layout pipeline. Root is at chart (0, 0). emit walks the
// tree one time and makes a flat EmitOutput.

import { emitLayout } from './emit';
import type { Dims } from './emit';
import type { LayoutIndices } from './indices';
import { buildRootPerson } from './root-person';

export function buildChart(rootId: number, ix: LayoutIndices, dims: Dims) {
  if (!ix.persons.has(rootId)) return null;
  const effectiveIx: LayoutIndices = {
    ...ix,
    couplePitch: (dims.boxW + dims.coupleGap) / (dims.boxW + dims.gapX)
  };
  const root = buildRootPerson(rootId, effectiveIx);
  return emitLayout(root, { x: 0, y: 0 }, dims);
}
