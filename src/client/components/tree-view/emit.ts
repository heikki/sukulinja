// The seam where the slot-unit and generation-unit offsets of the layout become
// absolute pixels. LayoutOffset (see layout-node.ts) is in slot units on both
// axes: a sub-slot x from sibship packing, and an integer-generation y.
// Endpoints inside a family are already in pixels.

import type { Extents, Point } from '@/client/pan-zoom';

import { FamilyNode } from './build/nodes/family-node';
import type { PersonSlot } from './build/nodes/family-node';
import type { LayoutNode } from './build/nodes/layout-node';
import { PersonNode } from './build/nodes/person-node';

export type { Extents, Point };

export interface Dims {
  boxW: number;
  boxH: number;
  gapX: number;
  // The gap between the two cards of a Couple. It is narrower than gapX, so a
  // Couple looks like one unit.
  coupleGap: number;
  gapY: number;
  // The distance of a Tie above the bottom edge of the cards.
  tieLift: number;
  tieOffset: number;
}

export interface Box {
  // A stable id for each instance: the path of node ids from the root. It is
  // unique also under pedigree collapse, where one person becomes many boxes
  // with the same personId. The keyed render uses it, and it matches a box
  // across a relayout.
  key: string;
  personId: number;
  pos: Point;
}

// A Tie, or the whole connector of a sibship. Its Drop, Bar and Legs draw as
// one path, so the outer turns can be round (see connectors.ts).
export type LineKind = 'tie' | 'sibship';

// A family-local line before the walk anchors it. The bare key identifies the
// line in its family. `key` on DrawnLine adds the path of the family before it.
interface RawLine {
  key: string;
  kind: LineKind;
  points: Point[];
  attach: string[];
}

export interface DrawnLine {
  // It starts with the path and is unique for each instance (see Box.key). The
  // render uses it as the key.
  key: string;
  // The bare family-local key. Both instances of a collapsed family share it.
  // It matches an edge across a relayout that re-roots the chart.
  baseKey: string;
  // The tag for the paint dispatch. emit does not read it.
  kind: LineKind;
  // The geometry of the path. A Tie has its two ends. A sibship has the top of
  // the Drop, a point on the Bar (its height), then the foot of each Leg in kid
  // order. The Transition slides a line through a move of these points.
  points: Point[];
  // The keys of the boxes of this line. For a Tie, they are its spouses. For
  // the one connector of a sibship (Drop, Bar and Legs), they are its parents
  // and every kid. The Transition slides a line only when all of these slide.
  // So a connector fades out and in when any of its boxes does.
  attach: string[];
}

export interface EmitOutput {
  boxes: Box[];
  lines: DrawnLine[];
  extents: Extents;
}

// The location of a FamilyNode in the walk: its own path, and the path and node
// of its parent.
interface FamilyPlace {
  nodePath: string;
  path: string;
  parent: LayoutNode | null;
}

// The box keys of the member slots of a family. The box of an owned slot is a
// child of the family node. A slot without a node is the upstream PersonNode
// above the family (its parent). An unknown person has no box and no key.
function slotKeys(slots: ReadonlyArray<PersonSlot | null>, place: FamilyPlace) {
  const keys: string[] = [];
  for (const slot of slots) {
    if (slot === null) continue;
    if (slot.node !== null) {
      keys.push(`${place.nodePath}/p${slot.personId}`);
    } else if (
      place.parent instanceof PersonNode &&
      place.parent.personId === slot.personId
    ) {
      keys.push(place.path);
    }
  }
  return keys;
}

// The part of the unique path key for each node (see Box.key).
function nodeKey(node: LayoutNode): string {
  if (node instanceof PersonNode) return `p${node.personId}`;
  if (node instanceof FamilyNode) return `f${node.famId}`;
  return 'n';
}

export function emitLayout(
  root: LayoutNode,
  startAbs: Point,
  dims: Dims
): EmitOutput {
  const slotPitch = dims.boxW + dims.gapX;
  const rowPitch = dims.boxH + dims.gapY;
  const boxHalfSlot = dims.boxW / slotPitch / 2;
  const halfW = dims.boxW / 2;
  const halfH = dims.boxH / 2;
  const tieY = halfH - dims.tieLift;
  const boxes: Box[] = [];
  const lines: DrawnLine[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  function walk(
    node: LayoutNode,
    abs: Point,
    path: string,
    parent: LayoutNode | null
  ) {
    // Each owned PersonNode or FamilyNode has a unique parent, and its siblings
    // have different ids. So this chain is a unique path that stays the same
    // across a relayout.
    const nodePath = path === '' ? nodeKey(node) : `${path}/${nodeKey(node)}`;
    if (node instanceof PersonNode) {
      const px = abs.x * slotPitch;
      const py = abs.y;
      boxes.push({
        key: nodePath,
        personId: node.personId,
        pos: { x: px, y: py }
      });
      if (px - halfW < minX) minX = px - halfW;
      if (py - halfH < minY) minY = py - halfH;
      if (px + halfW > maxX) maxX = px + halfW;
      if (py + halfH > maxY) maxY = py + halfH;
    } else if (node instanceof FamilyNode) {
      for (const line of familyLines(node, { nodePath, path, parent })) {
        lines.push({
          key: `${nodePath}/${line.key}`,
          baseKey: line.key,
          kind: line.kind,
          attach: line.attach,
          points: line.points.map((p) => ({
            x: (p.x + abs.x) * slotPitch,
            y: p.y + abs.y
          }))
        });
      }
    }
    for (const child of node.children) {
      walk(
        child,
        {
          x: abs.x + child.offset.x,
          y: abs.y + child.offset.y * rowPitch
        },
        nodePath,
        node
      );
    }
  }

  function familyLines(node: FamilyNode, place: FamilyPlace): RawLine[] {
    // The endpoints are in family-local coordinates (slot units for x, pixels
    // for y).
    const out: RawLine[] = [];
    const { husband, wife } = node;
    // A Tie joins two drawn boxes. A spouse with only a known id has no box.
    if (
      husband !== null &&
      wife !== null &&
      slotKeys([husband, wife], place).length === 2
    ) {
      // Ancestor step-fams can break the husband-left rule. The step-spouse can
      // be on the "wrong" side of Fa for the chronological placement. So the
      // endpoints come from the X order, not from the husband and wife roles.
      const leftX = Math.min(husband.localX, wife.localX);
      const rightX = Math.max(husband.localX, wife.localX);
      const ty =
        node.tieKind === 'centered'
          ? tieY
          : node.tieKind === 'nonprimary-left'
            ? tieY + dims.tieOffset
            : tieY - dims.tieOffset;
      out.push({
        key: `tie-${node.famId}`,
        kind: 'tie',
        points: [
          { x: leftX + boxHalfSlot, y: ty },
          { x: rightX - boxHalfSlot, y: ty }
        ],
        attach: slotKeys([husband, wife], place)
      });
    }
    const sibship = sibshipLine(node, place);
    if (sibship !== null) out.push(sibship);
    return out;
  }

  function sibshipLine(node: FamilyNode, place: FamilyPlace): RawLine | null {
    const { famId, husband, wife, kids, childAnchor } = node;
    const busY = rowPitch / 2;
    // The Drop is always vertical (see GLOSSARY.md "Bloodline pyramid",
    // ADR-0001). The Bar covers childAnchor.x and all kid Xs. So a one-kid
    // sibship with the Tie away from the column of the kid (depth ≥ 2) still
    // connects. A horizontal run goes from the Drop to the Leg of the kid.
    const anchorX = childAnchor.x;
    const parents = slotKeys([husband, wife], place);
    // A Drop needs a drawn item above it: the parent box at its column, or a
    // Tie between two boxes. Without one (unknown parents, or the empty slot of
    // an unknown spouse), its top is on the Bar. Then only the Bar and Legs
    // remain. A lone kid has nothing to join, so it gets no connector.
    const hangsFrom =
      childAnchor.kind === 'box-bottom'
        ? [husband, wife].filter((a) => a?.localX === childAnchor.x)
        : [husband, wife];
    const hasDrop =
      hangsFrom.length > 0 &&
      slotKeys(hangsFrom, place).length === hangsFrom.length;
    if (kids.length < (hasDrop ? 1 : 2)) return null;
    const anchorY = hasDrop
      ? childAnchor.kind === 'tie-midpoint'
        ? tieY
        : halfH
      : busY;
    return {
      key: `sib-${famId}`,
      kind: 'sibship',
      points: [
        { x: anchorX, y: anchorY },
        { x: anchorX, y: busY },
        ...kids.map((k) => ({ x: k.localX, y: dims.boxH / 2 + dims.gapY }))
      ],
      // The Drop, Bar and Legs are one connector between the couple and the
      // kids (see DrawnLine.attach). It attaches to both parents, for any
      // anchor of the Drop. A relayout can make a marriage primary or not. Then
      // the anchor moves between the box of a parent and the Tie, but the
      // connector is the same.
      attach: [...parents, ...slotKeys(kids, place)]
    };
  }

  walk(root, startAbs, '', null);
  return {
    boxes,
    lines,
    extents: { min: { x: minX, y: minY }, max: { x: maxX, y: maxY } }
  };
}
