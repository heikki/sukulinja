// The pan and zoom of a view, for the chart and the scan.
//
// - A drag moves the view and stretches it past its bounds (bounds.ts). After
//   the release, the view flings, or springs back within them.
// - A zoom turns about the pointer, which stays in place, however far the
//   content moves. The scale stays within its bounds.

import {
  coastWithin,
  dragWithin,
  easeScale,
  overshoot,
  withinScale
} from './bounds';
import type { Screen } from './bounds';
import { startFling } from './fling';
import type { FlingHandle, FlingOptions } from './fling';
import { zoomAround, zoomAt } from './transform';
import type { Extents, Point, ScaleBounds, Transform } from './transform';

interface PanningHost {
  // It is null until there is content to show.
  view: () => Transform | null;
  setView: (view: Transform) => void;
  // The extents of the content on the screen at `view`, and the screen with its
  // reach. Both are in the pixels of the panned element. It is null until
  // known.
  content: (view: Transform) => Extents | null;
  screen: () => Screen | null;
  scaleBounds: () => ScaleBounds;
  // The view of all the content, at the maximum zoom out. It is null until
  // known.
  fit: () => Transform | null;
  // Gets a call when a gesture is at rest: after a release or the end of a
  // zoom, and after all motion from it stops. A cancel does not call it.
  onRest?: () => void;
}

interface PanningOptions {
  fling: FlingOptions;
  dragThresholdPx: number;
  // A wheel zoom is at rest when no wheel event came for this time.
  zoomSettleMs: number;
}

// A sample of the move of the view during a drag: the time and the position. It
// records the view, not the pointer. So a release past the bounds bounces at
// the speed of the stretch.
interface Sample {
  t: number;
  at: Point;
}

// Moves apply as deltas to the current view. So the drag does not undo a refit
// or a zoom during the drag.
interface Drag {
  start: Point;
  last: Point;
  moved: boolean;
  // The total move of the view.
  travel: Point;
  // The last two samples, for the release velocity. Older samples could add
  // noise from changes of direction.
  samples: Sample[];
}

// `view` zoomed to exactly `scale` about `at`.
function zoomedTo(view: Transform, at: Point, scale: number): Transform {
  return { ...zoomAround(view, at, scale / view.scale), scale };
}

function sameView(a: Transform, b: Transform) {
  return (
    a.scale === b.scale &&
    Math.abs(a.pan.x - b.pan.x) < 1e-6 &&
    Math.abs(a.pan.y - b.pan.y) < 1e-6
  );
}

// The velocity of the view at the release, from its last two samples, in pixels
// per millisecond. It is zero when the samples do not give a velocity.
function releaseVelocity(samples: Sample[]) {
  const [prev, last] = samples;
  if (prev === undefined || last === undefined) return { x: 0, y: 0 };
  const dt = last.t - prev.t;
  if (dt <= 0) return { x: 0, y: 0 };
  return {
    x: (last.at.x - prev.at.x) / dt,
    y: (last.at.y - prev.at.y) / dt
  };
}

export class Panning {
  private drag: Drag | null = null;
  // The coast after the release of a drag.
  private fling: FlingHandle | null = null;
  private wheelRest: ReturnType<typeof setTimeout> | null = null;
  // The maximum zoom out of the view at the last resize of the screen.
  private lastMin: number | null = null;

  constructor(
    private readonly host: PanningHost,
    private readonly options: PanningOptions
  ) {}

  // Starts a drag from `at`, in client coordinates.
  start(at: Point) {
    this.stop();
    const travel = { x: 0, y: 0 };
    this.drag = {
      start: at,
      last: at,
      moved: false,
      travel,
      samples: [{ t: performance.now(), at: travel }]
    };
  }

  // Moves the pointer to `at`. The result is true while a drag runs.
  move(at: Point) {
    const drag = this.drag;
    if (drag === null) return false;
    const away = Math.hypot(at.x - drag.start.x, at.y - drag.start.y);
    if (!drag.moved && away < this.options.dragThresholdPx) return false;
    drag.moved = true;
    const delta = { x: at.x - drag.last.x, y: at.y - drag.last.y };
    drag.last = at;
    const view = this.host.view();
    const content = view === null ? null : this.host.content(view);
    const screen = this.host.screen();
    const move =
      content === null || screen === null
        ? delta
        : dragWithin(delta, content, screen);
    this.panBy(move);
    drag.travel = { x: drag.travel.x + move.x, y: drag.travel.y + move.y };
    drag.samples = [
      ...drag.samples.slice(-1),
      { t: performance.now(), at: drag.travel }
    ];
    return true;
  }

  // The release. A drag that moved flings, or springs back from past its
  // bounds.
  end() {
    const drag = this.drag;
    this.drag = null;
    if (drag?.moved !== true) return;
    this.fling = startFling(releaseVelocity(drag.samples), this.options.fling, {
      over: () => {
        const view = this.host.view();
        const content = view === null ? null : this.host.content(view);
        const screen = this.host.screen();
        return content === null || screen === null
          ? { x: 0, y: 0 }
          : overshoot(content, screen);
      },
      onTick: (dx, dy) => {
        this.panBy({ x: dx, y: dy });
      },
      coast: (dx, dy) => {
        const view = this.host.view();
        const content = view === null ? null : this.host.content(view);
        const screen = this.host.screen();
        const moved =
          content === null || screen === null
            ? { x: dx, y: dy }
            : coastWithin({ x: dx, y: dy }, content, screen);
        this.panBy(moved);
        return moved;
      },
      onEnd: () => {
        this.fling = null;
        this.host.onRest?.();
      }
    });
    if (this.fling === null) this.host.onRest?.();
  }

  // Zooms by `factor` around `at` on the screen, which stays in place. The
  // scale stops at its bounds. The content moves to any place that the zoom
  // gives. The result is false at a limit, where no zoom occurs.
  zoomBy(factor: number, at: Point) {
    this.stop();
    const view = this.host.view();
    if (view === null) return true;
    const { scale } = zoomAt(view, at, factor, this.host.scaleBounds());
    if (scale === view.scale) return false;
    this.host.setView(zoomedTo(view, at, scale));
    return true;
  }

  // A wheel zoom by `factor` around `at`. It slows to stop at the scale bounds
  // and does not stop sharply. So the momentum of a trackpad after the release
  // slows to stop at a limit.
  wheel(factor: number, at: Point) {
    const view = this.host.view();
    if (view === null) return;
    const scale = easeScale(view.scale, factor, this.host.scaleBounds());
    // At a limit, the scroll is complete. The remaining momentum has nothing to
    // zoom, so the view stops immediately and does not wait for it.
    if (scale === view.scale) {
      if (this.wheelRest === null) return;
      this.stopWheelRest();
      this.zoomEnded();
      return;
    }
    this.wheelTurned();
    this.stop();
    this.host.setView(zoomedTo(view, at, scale));
  }

  // Gets a call at the end of a pinch or a single zoom. The view is at rest,
  // unless a drag or a fling controls it.
  zoomEnded() {
    if (this.drag === null && this.fling === null) this.host.onRest?.();
  }

  // Gets a call after a resize of the screen. The view comes back within its
  // bounds immediately, about the centre of the screen, unless a drag or a
  // fling controls it. A view at the maximum zoom out gets a new fit. The
  // result is true when the view moved.
  keepWithin() {
    const bounds = this.host.scaleBounds();
    const lastMin = this.lastMin;
    this.lastMin = bounds.minScale;
    const view = this.host.view();
    const screen = this.host.screen();
    if (this.drag !== null || this.fling !== null) return false;
    if (view === null || screen === null) return false;
    const fitted =
      lastMin !== null && Math.abs(view.scale / lastMin - 1) < 1e-6;
    const from = fitted ? (this.host.fit() ?? view) : view;
    const centre = { x: screen.width / 2, y: screen.height / 2 };
    const zoomed = zoomedTo(from, centre, withinScale(from.scale, bounds));
    const content = this.host.content(zoomed);
    if (content === null) return false;
    const over = overshoot(content, screen);
    const to = {
      scale: zoomed.scale,
      pan: { x: zoomed.pan.x - over.x, y: zoomed.pan.y - over.y }
    };
    if (sameView(to, view)) return false;
    this.host.setView(to);
    return true;
  }

  // Stops the motion for a zoom, a new gesture or a jump to another place.
  stop() {
    this.fling?.cancel();
    this.fling = null;
  }

  dispose() {
    this.stop();
    this.stopWheelRest();
    this.drag = null;
  }

  // A wheel scroll is at rest after it stops.
  private wheelTurned() {
    this.stopWheelRest();
    this.wheelRest = setTimeout(() => {
      this.wheelRest = null;
      this.zoomEnded();
    }, this.options.zoomSettleMs);
  }

  private panBy(delta: Point) {
    if (delta.x === 0 && delta.y === 0) return;
    const view = this.host.view();
    if (view === null) return;
    const { pan } = view;
    this.host.setView({
      ...view,
      pan: { x: pan.x + delta.x, y: pan.y + delta.y }
    });
  }

  private stopWheelRest() {
    if (this.wheelRest === null) return;
    clearTimeout(this.wheelRest);
    this.wheelRest = null;
  }
}
