// The limits of a view.
//
// - Content that fits on the screen stays fully on it.
// - Larger content covers the screen. Each edge can come inside the screen by
//   the reach of the screen, or by the overflow of the content when that is
//   less. So the bounds become looser as the view zooms in from a fit.
// - The scale stays within its bounds.
// - A drag past the bounds of the content stretches like a rubber band. After
//   the release, the view springs back (fling.ts). A fling slows to stop at the
//   bounds.
// - A zoom moves the content to any place, but stops sharply at the scale
//   bounds. A wheel zoom slows to stop at them.

import type { Extents, Point, ScaleBounds, Viewport } from './transform';

// The distance that the edges of the content can come inside the screen. `min`
// is for the left and top edges, and `max` is for the right and bottom edges.
export interface Reach {
  min: Point;
  max: Point;
}

// The screen that holds the content. With no reach, larger content fills it.
export interface Screen extends Viewport {
  reach?: Reach;
}

// One axis of a screen.
interface Axis {
  size: number;
  reach: { min: number; max: number };
}

function axes(screen: Screen) {
  const { width, height, reach } = screen;
  return {
    x: {
      size: width,
      reach: { min: reach?.min.x ?? 0, max: reach?.max.x ?? 0 }
    },
    y: {
      size: height,
      reach: { min: reach?.min.y ?? 0, max: reach?.max.y ?? 0 }
    }
  };
}

// The part of a drag past the bounds that the view follows at first. The part
// becomes smaller as the view goes further out.
const STRETCH = 0.55;

// The shown overshoot for a `raw` overshoot of a drag. It is at most `give`.
function stretch(raw: number, give: number) {
  const shown = give * (1 - 1 / ((STRETCH * Math.abs(raw)) / give + 1));
  return Math.sign(raw) * shown;
}

// The reverse of `stretch`.
function unstretch(shown: number, give: number) {
  const raw = (give / STRETCH) * (1 / (1 - Math.abs(shown) / give) - 1);
  return Math.sign(shown) * raw;
}

// The shown overshoot after a drag from `over` (as shown) to `raw` (as followed
// exactly). Further out, the view stretches. Back in, it follows the drag. When
// the overshoot is already at `give` (as after a zoom), it goes no further.
function stretched(over: number, raw: number, give: number) {
  const from = Math.sign(raw) === Math.sign(over) ? over : 0;
  if (Math.abs(raw) <= Math.abs(from)) return raw;
  if (Math.abs(from) >= give) return from;
  return stretch(unstretch(from, give) + raw - from, give);
}

// The possible start positions on one axis for content from `min` to `max`.
// Content that fits can start at any position that keeps it on the screen.
// Larger content can start at any position that keeps the screen covered, less
// the reach that its overflow allows at each edge.
function axisRange(min: number, max: number, axis: Axis) {
  const spare = axis.size - (max - min);
  const over = Math.max(0, -spare);
  return {
    lo: Math.min(0, spare) - Math.min(over, axis.reach.max),
    hi: Math.max(0, spare) + Math.min(over, axis.reach.min)
  };
}

// The distance of the content past its bounds on one axis.
function axisOvershoot(min: number, max: number, axis: Axis) {
  const { lo, hi } = axisRange(min, max, axis);
  return min - Math.min(hi, Math.max(lo, min));
}

// The distance of `content` on the screen past its bounds in `view`. The value
// is positive when the content went right or down of them.
export function overshoot(content: Extents, view: Screen): Point {
  const { x, y } = axes(view);
  return {
    x: axisOvershoot(content.min.x, content.max.x, x),
    y: axisOvershoot(content.min.y, content.max.y, y)
  };
}

// The move of the content for a drag of `delta`. Within its bounds, the content
// follows all of the drag. Past them, it stretches, by at most the size of the
// screen.
export function dragWithin(
  delta: Point,
  content: Extents,
  view: Screen
): Point {
  const moved = {
    min: { x: content.min.x + delta.x, y: content.min.y + delta.y },
    max: { x: content.max.x + delta.x, y: content.max.y + delta.y }
  };
  const before = overshoot(content, view);
  const after = overshoot(moved, view);
  return {
    x: delta.x + stretched(before.x, after.x, view.width) - after.x,
    y: delta.y + stretched(before.y, after.y, view.height) - after.y
  };
}

// The result scale of a zoom from `scale` toward `target`. Within `bounds`, the
// zoom goes all the way. Past them, it does not go. When the scale is already
// past the bounds (as after a fit to a very large chart), a zoom back in
// follows, and a zoom further out does not move.
export function holdScale(scale: number, target: number, bounds: ScaleBounds) {
  const { minScale, maxScale } = bounds;
  if (target > maxScale) return Math.max(maxScale, Math.min(scale, target));
  if (target < minScale) return Math.min(minScale, Math.max(scale, target));
  return target;
}

export function withinScale(scale: number, bounds: ScaleBounds) {
  return Math.min(bounds.maxScale, Math.max(bounds.minScale, scale));
}

// When an easing is closer than this to its bound, it stops at the bound.
const ARRIVED = { log: 1e-3, px: 0.5 };
// The distance from its bound where an easing starts. For a zoom, it is a
// quarter of zoom from the limit. For a pan, it is an eighth of the view from
// an edge.
const EASE_LOG = Math.log(1.25);
const EASE_SHARE = 1 / 8;

// The new distance inside a bound, after a move of `step` toward it from `room`
// inside it. A negative `step` moves away. Within `ease` of the bound, the move
// closes only a part of the remaining distance. So it slows to stop at the
// bound and does not cross it. When it is already past the bound, it can only
// go back.
function easeToward(room: number, step: number, ease: number) {
  if (room <= 0) return step > 0 ? room : room - step;
  // This stretches the distances within `ease`. So a constant step closes less
  // of them each time.
  const out = room >= ease ? room : ease + ease * Math.log(room / ease);
  const moved = out - step;
  return moved >= ease ? moved : ease * Math.exp((moved - ease) / ease);
}

// The result scale of a wheel zoom by `factor` from `scale`. It slows to stop
// at a limit of `bounds`, and does not go past it.
export function easeScale(scale: number, factor: number, bounds: ScaleBounds) {
  const max = Math.log(bounds.maxScale);
  const min = Math.log(bounds.minScale);
  const log = Math.log(scale);
  const step = Math.log(factor);
  if (step >= 0) {
    const room = easeToward(max - log, step, EASE_LOG);
    return room < ARRIVED.log ? bounds.maxScale : Math.exp(max - room);
  }
  const room = easeToward(log - min, -step, EASE_LOG);
  return room < ARRIVED.log ? bounds.minScale : Math.exp(min + room);
}

// The move of the content on one axis for a coast of `delta`. In the last
// eighth of the view, it slows to stop at its bound, and does not pass it.
function axisCoast(min: number, max: number, axis: Axis, delta: number) {
  if (delta === 0) return 0;
  const { lo, hi } = axisRange(min, max, axis);
  const room = delta > 0 ? hi - min : min - lo;
  if (room <= 0) return 0;
  let left = easeToward(room, Math.abs(delta), axis.size * EASE_SHARE);
  if (left < ARRIVED.px) left = 0;
  return Math.sign(delta) * (room - left);
}

// The move of the content on the screen for a coast of `delta`. Well within its
// bounds, it follows all of the coast. Near them, it slows to stop at them.
export function coastWithin(
  delta: Point,
  content: Extents,
  view: Screen
): Point {
  const { x, y } = axes(view);
  return {
    x: axisCoast(content.min.x, content.max.x, x, delta.x),
    y: axisCoast(content.min.y, content.max.y, y, delta.y)
  };
}
