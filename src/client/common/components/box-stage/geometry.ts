// The geometry of a Box on a picture on a stage. It gives the screen position
// of a Box as the view pans and zooms, and the Box under a drawn rectangle. It
// also keeps a Box on its picture. A Box is in pixels of the full-size picture.

import type { Point, Transform, Viewport } from '@/client/common/ui/pan-zoom';
import type { Box } from '@/shared/types';

interface StageRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

// The position of a Box on the stage, in pixels. Its picture pixels move with
// the picture. It draws without a transform, so its outline keeps one width at
// all zooms.
export function boxOnStage(box: Box, view: Transform): StageRect {
  return {
    left: view.pan.x + view.scale * box.left,
    top: view.pan.y + view.scale * box.top,
    width: view.scale * box.width,
    height: view.scale * box.height
  };
}

// The Box under a rectangle on the stage, in pixels of the picture. This is the
// reverse of `boxOnStage`.
export function boxFromStage(rect: StageRect, view: Transform): Box {
  return {
    left: (rect.left - view.pan.x) / view.scale,
    top: (rect.top - view.pan.y) / view.scale,
    width: rect.width / view.scale,
    height: rect.height / view.scale
  };
}

// The move along one axis that brings a span into the room from `low` to
// `high`. A span in the room does not move. A span longer than the room moves
// to its centre.
function shiftAlong(start: number, length: number, low: number, high: number) {
  if (length > high - low) return (low + high - length) / 2 - start;
  if (start < low) return low - start;
  if (start + length > high) return high - start - length;
  return 0;
}

// The move of the view that brings a rectangle on the stage into `room`, with
// `margin` pixels at each edge. The room starts at the top left of the stage.
export function shiftInto(
  rect: StageRect,
  room: Viewport,
  margin: number
): Point {
  return {
    x: shiftAlong(rect.left, rect.width, margin, room.width - margin),
    y: shiftAlong(rect.top, rect.height, margin, room.height - margin)
  };
}

// The smallest Box in each direction, in fractions of the picture.
const MIN_BOX = 0.002;

export function clampBox(box: Box, size: Viewport): Box {
  const min = { x: MIN_BOX * size.width, y: MIN_BOX * size.height };
  const left = Math.min(Math.max(0, box.left), size.width - min.x);
  const top = Math.min(Math.max(0, box.top), size.height - min.y);
  const right = Math.min(
    size.width,
    Math.max(box.left + box.width, left + min.x)
  );
  const bottom = Math.min(
    size.height,
    Math.max(box.top + box.height, top + min.y)
  );
  return { left, top, width: right - left, height: bottom - top };
}

// The Box in whole pixels, as the save needs it (the GEDCOM CROP). It stays on
// the picture and is at least one pixel in each direction.
export function wholeBox(box: Box, size: Viewport): Box {
  const left = Math.min(Math.round(box.left), size.width - 1);
  const top = Math.min(Math.round(box.top), size.height - 1);
  const right = Math.min(size.width, Math.round(box.left + box.width));
  const bottom = Math.min(size.height, Math.round(box.top + box.height));
  return {
    left,
    top,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top)
  };
}

function median(values: number[]) {
  const sorted = values.toSorted((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]!
    : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

// A new Box with its centre at `at`, in pixels of the picture of `size`. It
// stays on the picture, in whole pixels. Its size is the size of the other
// Boxes on the picture. With no other Boxes, its size is `usual`, in fractions
// of the picture.
export function newBox(
  at: Point,
  others: Box[],
  size: Viewport,
  usual: { width: number; height: number }
): Box {
  const width = Math.min(
    size.width,
    others.length === 0
      ? usual.width * size.width
      : median(others.map((b) => b.width))
  );
  const height = Math.min(
    size.height,
    others.length === 0
      ? usual.height * size.height
      : median(others.map((b) => b.height))
  );
  const left = Math.min(Math.max(0, at.x - width / 2), size.width - width);
  const top = Math.min(Math.max(0, at.y - height / 2), size.height - height);
  return wholeBox({ left, top, width, height }, size);
}

function centreX(box: Box) {
  return box.left + box.width / 2;
}

function centreY(box: Box) {
  return box.top + box.height / 2;
}

// A Box must overlap its nearest Box in the row from top to bottom by this
// part of the lower height.
const SAME_ROW = 0.5;

// True when `box` overlaps enough the Box of `row` that is nearest to it from
// side to side. A comparison with the whole row lets the rows of a dense group
// Photo run together.
function inRow(row: Box[], box: Box) {
  const x = centreX(box);
  const nearest = row.reduce((a, b) =>
    Math.abs(centreX(b) - x) < Math.abs(centreX(a) - x) ? b : a
  );
  const overlap =
    Math.min(nearest.top + nearest.height, box.top + box.height) -
    Math.max(nearest.top, box.top);
  return overlap >= SAME_ROW * Math.min(nearest.height, box.height);
}

// The items in the order that a reader reads their Boxes: the top row first,
// and each row from left to right. The Boxes come in the order of their
// centres from the top. A Box joins the last row when it overlaps the row
// enough. Else it starts a new row.
export function readingOrder<T>(items: T[], boxOf: (item: T) => Box) {
  const sorted = items.toSorted(
    (a, b) => centreY(boxOf(a)) - centreY(boxOf(b))
  );
  const rows: T[][] = [];
  for (const item of sorted) {
    const row = rows.at(-1);
    if (row !== undefined && inRow(row.map(boxOf), boxOf(item))) {
      row.push(item);
    } else {
      rows.push([item]);
    }
  }
  return rows.flatMap((row) =>
    row.sort((a, b) => boxOf(a).left - boxOf(b).left)
  );
}
