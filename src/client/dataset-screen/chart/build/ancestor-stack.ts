// The Ancestor stack, of the bloodline only: the recursive pyramid above the
// Parent row. It returns the parent FamilyNode of `kidId`. The caller gives the
// kids slot: a single Anchor at depth ≥ 2, or the full Aunts/Uncles sibship at
// depth 1 from parent-row. The caller also gives the anchor of the parent
// Couple. ancestorAnchors finds the anchors from the real shape of each
// pyramid (ADR-0050).

import { buildCenteredFamily } from './family';
import { couplePitch, isPersonKnown } from './indices';
import type { LayoutIndices } from './indices';
import type { FamilyNode, PersonSlot } from './nodes/family-node';
import { PersonNode } from './nodes/person-node';

export function buildAncestorStack(
  kidId: number,
  kidDepth: number,
  kidChartX: number,
  kids: readonly PersonSlot[],
  ix: LayoutIndices,
  // The X of the anchor of the parent Couple, relative to kidId. The anchor is
  // the middle of the Tie, or the column of a lone parent.
  anchorXLocal: number
): FamilyNode | null {
  if (kidDepth >= ix.levels) return null;
  const fam = ix.parentFamByPerson.get(kidId);
  if (fam === undefined) return null;
  const husbandId = isPersonKnown(fam.husband_id, ix) ? fam.husband_id : null;
  const wifeId = isPersonKnown(fam.wife_id, ix) ? fam.wife_id : null;
  if (husbandId === null && wifeId === null) return null;

  const pitch = couplePitch(ix);
  const both = husbandId !== null && wifeId !== null;
  const half = both ? pitch / 2 : 0;
  const anchors = ancestorAnchors(husbandId, wifeId, kidDepth + 1, ix);
  const anchorChartX = kidChartX + anchorXLocal;
  const husbandNode = buildAncestorPerson(
    husbandId,
    kidDepth + 1,
    anchorChartX - half,
    anchors.husband,
    ix
  );
  const wifeNode = buildAncestorPerson(
    wifeId,
    kidDepth + 1,
    anchorChartX + half,
    anchors.wife,
    ix
  );

  return buildCenteredFamily({
    famId: fam.id,
    husband: husbandNode,
    wife: wifeNode,
    kids,
    tieXLocal: anchorXLocal,
    loneDropXLocal: anchorXLocal,
    couplePitch: pitch
  });
}

// No marriages, because ADR-0002 hides step-fams above the Parent row.
function buildAncestorPerson(
  personId: number | null,
  depth: number,
  chartX: number,
  anchorXLocal: number,
  ix: LayoutIndices
): PersonNode | null {
  if (personId === null) return null;
  const kid: PersonSlot = { node: null, personId, localX: 0 };
  const childhood = buildAncestorStack(
    personId,
    depth,
    chartX,
    [kid],
    ix,
    anchorXLocal
  );
  return new PersonNode(personId, childhood, [], null);
}

// ─────────────────────────────────────────────────────────────────────────
// The shape of a pyramid
// ─────────────────────────────────────────────────────────────────────────

// A Reach holds the left and right edges of one row, in slot units. The edges
// include the half-gap padding of the boxes, as the extents of a slot do.
interface Reach {
  left: number;
  right: number;
}

// A Shape holds the rows of the pyramid over a person, from the parent Couple
// up. Its X values are relative to the anchor of the parent Couple.
type Shape = readonly Reach[];

interface Anchors {
  husband: number;
  wife: number;
}

// The build of one chart measures each pyramid one time. The key is the person
// and the depth, because the Generation limit cuts a deeper copy sooner.
const shapeCache = new WeakMap<LayoutIndices, Map<string, Shape | null>>();

// ancestorAnchors gives the anchors of the parent Couples of a husband and a
// wife, each relative to its own person. The husband and the wife stand one
// Couple pitch apart. A person with no spouse in the Couple stands alone.
//
// Each parent Couple first takes its stacked place (ADR-0049). The father
// stands over a husband, and the mother stands over a wife. A lone parent, or
// a person with no spouse, has the parent Couple centred over them. When both
// the husband and the wife have a pyramid, the two sides never mix. The Tie
// between them divides the two sides on every row (ADR-0050).
export function ancestorAnchors(
  husbandId: number | null,
  wifeId: number | null,
  depth: number,
  ix: LayoutIndices
): Anchors {
  const pitch = couplePitch(ix);
  const both = husbandId !== null && wifeId !== null;
  let husband = both ? stackedAnchor(husbandId, depth, 1, ix) : 0;
  let wife = both ? stackedAnchor(wifeId, depth, -1, ix) : 0;
  if (both) {
    const husbandShape = shapeOver(husbandId, depth, ix);
    const wifeShape = shapeOver(wifeId, depth, ix);
    if (husbandShape !== null && wifeShape !== null) {
      // The husband is at -pitch / 2, and the wife is at +pitch / 2. The
      // pyramid of the husband stays left of the Tie at 0 on every row. The
      // pyramid of the wife stays right of it. The two sides can come as near
      // as the two cards of a Couple. The reach of a shape has a half normal
      // gap, so `slack` gives back the difference to a half Couple gap.
      const slack = (1 - pitch) / 2;
      husband = Math.min(husband, pitch / 2 + slack - rightmost(husbandShape));
      wife = Math.max(wife, -pitch / 2 - slack - leftmost(wifeShape));
    }
  }
  return { husband, wife };
}

// The side of the person in the Couple below sets the stacked anchor. A lone
// parent above has its anchor over the person.
function stackedAnchor(
  personId: number,
  depth: number,
  side: 1 | -1,
  ix: LayoutIndices
) {
  if (parentsOf(personId, depth, ix)?.kind !== 'couple') return 0;
  return (side * couplePitch(ix)) / 2;
}

// parentsOf gives the known parents of a person whose parent Couple the chart
// draws at `depth`. It gives null when the chart draws no parent there.
function parentsOf(personId: number, depth: number, ix: LayoutIndices) {
  if (depth >= ix.levels) return null;
  const fam = ix.parentFamByPerson.get(personId);
  if (fam === undefined) return null;
  const husbandId = isPersonKnown(fam.husband_id, ix) ? fam.husband_id : null;
  const wifeId = isPersonKnown(fam.wife_id, ix) ? fam.wife_id : null;
  if (husbandId === null && wifeId === null) return null;
  const kind = husbandId !== null && wifeId !== null ? 'couple' : 'lone';
  return { husbandId, wifeId, kind };
}

// shapeOver gives the shape of the pyramid over a person at `depth`. It gives
// null when the person has no parent to draw.
function shapeOver(
  personId: number,
  depth: number,
  ix: LayoutIndices
): Shape | null {
  let cache = shapeCache.get(ix);
  if (cache === undefined) {
    cache = new Map();
    shapeCache.set(ix, cache);
  }
  const key = `${personId}@${depth}`;
  if (cache.has(key)) return cache.get(key)!;
  const shape = measureShape(personId, depth, ix);
  cache.set(key, shape);
  return shape;
}

function measureShape(
  personId: number,
  depth: number,
  ix: LayoutIndices
): Shape | null {
  const parents = parentsOf(personId, depth, ix);
  if (parents === null) return null;
  const { husbandId, wifeId } = parents;
  const half = parents.kind === 'couple' ? couplePitch(ix) / 2 : 0;
  const anchors = ancestorAnchors(husbandId, wifeId, depth + 1, ix);
  const rows: Reach[] = [{ left: -half - 0.5, right: half + 0.5 }];
  if (husbandId !== null) {
    const above = shapeOver(husbandId, depth + 1, ix);
    if (above !== null) addRows(rows, above, -half + anchors.husband);
  }
  if (wifeId !== null) {
    const above = shapeOver(wifeId, depth + 1, ix);
    if (above !== null) addRows(rows, above, half + anchors.wife);
  }
  return rows;
}

// addRows adds the rows of `above`, moved by `dx`, to `rows`. The first row of
// `above` goes on the second row of `rows`.
function addRows(rows: Reach[], above: Shape, dx: number) {
  above.forEach((reach, i) => {
    const row = rows[i + 1];
    const moved = { left: reach.left + dx, right: reach.right + dx };
    rows[i + 1] =
      row === undefined
        ? moved
        : {
            left: Math.min(row.left, moved.left),
            right: Math.max(row.right, moved.right)
          };
  });
}

// rightmost and leftmost give the reach of a shape on its widest side.
function rightmost(shape: Shape) {
  return Math.max(...shape.map((r) => r.right));
}

function leftmost(shape: Shape) {
  return Math.min(...shape.map((r) => r.left));
}
