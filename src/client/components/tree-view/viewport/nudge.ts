// The re-root Nudge: the pan that keeps the important part of the chart on the
// canvas. Pure geometry over the pan-zoom transform.

import { chartToScreen } from '@/client/pan-zoom';
import type { Extents, Point, Transform, Viewport } from '@/client/pan-zoom';

interface Span {
  low: number;
  high: number;
}

interface AxisSpan {
  region: Span;
  chart: Span;
  cores: Span[];
  anchor: number;
}

// The smallest extra shift that moves the span inside [margin, size - margin].
function pullInside(span: Span, shift: number, size: number, margin: number) {
  const low = span.low + shift;
  const high = span.high + shift;
  if (low < margin) return shift + margin - low;
  if (high > size - margin) return shift - (high - (size - margin));
  return shift;
}

// The shift that keeps the region on the screen. A region that clips goes to
// the centre. For a region that is too large, the anchor of Root goes to the
// centre. Then the first core that fits moves back inside the margins. So the
// clip is on the rest of the row, not on the most important part.
function regionShift(span: AxisSpan, size: number, margin: number) {
  const { region, cores, anchor } = span;
  const room = size - margin * 2;
  if (region.high - region.low > room) {
    const shift = size / 2 - anchor;
    const core = cores.find((c) => c.high - c.low <= room);
    return core === undefined ? shift : pullInside(core, shift, size, margin);
  }
  if (region.low >= margin && region.high <= size - margin) return 0;
  return size / 2 - (region.low + region.high) / 2;
}

// Moves the chart, so its edge never leaves empty canvas on one side while the
// other side clips.
function coverShift(chart: Span, shift: number, size: number, margin: number) {
  const low = chart.low + shift;
  const high = chart.high + shift;
  if (low > margin) return shift - (low - margin);
  if (high < size - margin) return shift + (size - margin - high);
  return shift;
}

// One axis of the Nudge. A chart that fits inside [margin, size - margin] does
// not move, unless an edge clips. Then the whole chart goes to the centre. A
// chart that is too large keeps its region on the screen, and then covers the
// canvas, so no empty canvas shows.
function nudgeAxis(pan: number, span: AxisSpan, size: number, margin: number) {
  const { chart } = span;
  if (chart.high - chart.low <= size - margin * 2) {
    if (chart.low >= margin && chart.high <= size - margin) return pan;
    return pan + size / 2 - (chart.low + chart.high) / 2;
  }
  const shift = regionShift(span, size, margin);
  return pan + coverShift(chart, shift, size, margin);
}

interface NudgeTarget {
  // The rectangle in chart coordinates to keep on the screen.
  region: Extents;
  // The extents of the whole chart. So the Nudge does not leave the canvas
  // empty on one side while the other side clips.
  chart: Extents;
  // The areas to keep on the screen first, when the region is too large for an
  // axis. The most preferred is first. The Nudge uses the first that fits an
  // axis.
  cores: Extents[];
  // The chart point that stays in the centre on an axis where the region is too
  // large.
  root: Point;
  viewBoxOrigin: Point;
  canvas: Viewport;
  marginPx: number;
}

// The pan that keeps the region, and as much of the chart as fits, on the
// canvas, with marginPx of padding. The scale does not change.
export function nudgeIntoView(t: Transform, target: NudgeTarget): Point {
  const { region, chart, cores, root, viewBoxOrigin, canvas, marginPx } =
    target;
  function place(p: Point) {
    return chartToScreen(t, p, viewBoxOrigin);
  }
  const rLo = place(region.min);
  const rHi = place(region.max);
  const cLo = place(chart.min);
  const cHi = place(chart.max);
  const coresLo = cores.map((c) => place(c.min));
  const coresHi = cores.map((c) => place(c.max));
  const at = place(root);
  return {
    x: nudgeAxis(
      t.pan.x,
      {
        region: { low: rLo.x, high: rHi.x },
        chart: { low: cLo.x, high: cHi.x },
        cores: cores.map((_, i) => ({
          low: coresLo[i]!.x,
          high: coresHi[i]!.x
        })),
        anchor: at.x
      },
      canvas.width,
      marginPx
    ),
    y: nudgeAxis(
      t.pan.y,
      {
        region: { low: rLo.y, high: rHi.y },
        chart: { low: cLo.y, high: cHi.y },
        cores: cores.map((_, i) => ({
          low: coresLo[i]!.y,
          high: coresHi[i]!.y
        })),
        anchor: at.y
      },
      canvas.height,
      marginPx
    )
  };
}
