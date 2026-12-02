// Pure geometry for a pan and zoom transform over content: the chart of the
// tree view, or a scan in the Scan viewer. This module has no DOM and no Lit.
// The component keeps the `{ pan, scale }` state and calls these helpers.
//
// In the chart, the viewBox of the SVG maps `chart → SVG-pixel`, so
// `viewBoxOrigin = extents.min - margin`. The .pan div around it applies
// `translate(pan) scale(scale)` to that SVG. The origin of an image is 0,0.
//
// So: screen = pan + scale * (chart - viewBoxOrigin).

import { holdScale } from './bounds';

export interface Point {
  x: number;
  y: number;
}

export interface Extents {
  min: Point;
  max: Point;
}

export interface Transform {
  pan: Point;
  scale: number;
}

export interface ScaleBounds {
  minScale: number;
  maxScale: number;
}

export interface Viewport {
  width: number;
  height: number;
}

export interface FitOptions {
  maxScale: number;
  marginPx: number;
}

export function chartToScreen(
  t: Transform,
  chartPoint: Point,
  viewBoxOrigin: Point
): Point {
  return {
    x: t.pan.x + t.scale * (chartPoint.x - viewBoxOrigin.x),
    y: t.pan.y + t.scale * (chartPoint.y - viewBoxOrigin.y)
  };
}

// Gives the pan that puts chartPoint at screenPoint, for a known scale. The
// wheel zoom uses it to keep its anchor. The re-root also uses it to keep a
// card in place.
export function pinChartPointAtScreen(
  scale: number,
  chartPoint: Point,
  screenPoint: Point,
  viewBoxOrigin: Point
): Point {
  return {
    x: screenPoint.x - scale * (chartPoint.x - viewBoxOrigin.x),
    y: screenPoint.y - scale * (chartPoint.y - viewBoxOrigin.y)
  };
}

// Gives the Transform that fits `extents` into `viewport`, in the centre, with
// `marginPx` of space on each side. The scale has a limit of `maxScale`, so
// small charts do not grow past 1:1.
export function fitTo(
  extents: Extents,
  viewBoxOrigin: Point,
  viewport: Viewport,
  opts: FitOptions
): Transform {
  const contentW = extents.max.x - extents.min.x;
  const contentH = extents.max.y - extents.min.y;
  const availW = Math.max(0, viewport.width - opts.marginPx * 2);
  const availH = Math.max(0, viewport.height - opts.marginPx * 2);
  const fitScaleX = contentW > 0 ? availW / contentW : opts.maxScale;
  const fitScaleY = contentH > 0 ? availH / contentH : opts.maxScale;
  const scale = Math.min(fitScaleX, fitScaleY, opts.maxScale);
  const chartCenter = {
    x: (extents.min.x + extents.max.x) / 2,
    y: (extents.min.y + extents.max.y) / 2
  };
  const pan = pinChartPointAtScreen(
    scale,
    chartCenter,
    { x: viewport.width / 2, y: viewport.height / 2 },
    viewBoxOrigin
  );
  return { pan, scale };
}

// A zoom with the cursor as anchor. It gives a new Transform with the scale
// multiplied by `factor`. It adjusts the pan, so the chart point under
// cursorScreen stays there at the new scale.
//
// The scale stops at `bounds` (bounds.ts). From outside them (as after a fit to
// a very large chart), it goes no further out.
//
// viewBoxOrigin cancels out in the math, because the chart point under the
// cursor is the same before and after. So it is not a parameter here.
export function zoomAt(
  t: Transform,
  cursorScreen: Point,
  factor: number,
  bounds: ScaleBounds
): Transform {
  const newScale = holdScale(t.scale, t.scale * factor, bounds);
  return {
    ...zoomAround(t, cursorScreen, newScale / t.scale),
    scale: newScale
  };
}

// Scales `t` by `ratio` about `at` on the screen, which stays in place.
export function zoomAround(t: Transform, at: Point, ratio: number): Transform {
  // Put (chart - vbo) = (cursor - pan) / scale into the pin formula:
  //   newPan = cursor - (newScale / oldScale) * (cursor - oldPan)
  return {
    scale: t.scale * ratio,
    pan: {
      x: at.x - ratio * (at.x - t.pan.x),
      y: at.y - ratio * (at.y - t.pan.y)
    }
  };
}
