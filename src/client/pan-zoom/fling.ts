// A pan after its release. It coasts as momentum does and slows exponentially.
// It slows to stop at its bounds (bounds.ts) and does not pass them.
//
// When the release is already past the bounds, as after a stretched drag, the
// pan springs back. The spring is critically damped, so it comes back without a
// wobble. The fling drops the outward speed, so the pan goes no further past
// the bounds.
//
// Each axis moves independently. A flick into the top edge stops there, but
// still coasts to the side.

import type { MomentumOptions } from './momentum';
import type { Point } from './transform';

export interface FlingOptions extends MomentumOptions {
  // The time constant of the spring. A bounce from the bound peaks after this
  // time. It comes back within about seven times this time.
  springMs: number;
}

export interface FlingHandle {
  cancel: () => void;
}

interface FlingHandlers {
  // The current distance of the content past its bounds (`overshoot`).
  over: () => Point;
  // Moves by one frame of the spring back.
  onTick: (dx: number, dy: number) => void;
  // Moves by one frame of the coast, and slows it to stop at the bounds. The
  // result is the actual move.
  coast: (dx: number, dy: number) => Point;
  // Gets a call when both axes are at rest. A cancel does not call it.
  onEnd: () => void;
}

// A distance to the bound that is less than this counts as at the bound.
const REST_PX = 0.5;

// A spring back to the bound: its start distance past the bound, its speed, and
// its start time.
interface Spring {
  from: number;
  v: number;
  t: number;
}

class AxisFling {
  resting = false;

  get coasting() {
    return this.spring === null && !this.resting;
  }

  // A coast of `asked` that the bounds limit to `moved`. When a bound stops it,
  // it stays at rest there.
  coasted(asked: number, moved: number) {
    if (asked !== 0 && moved === 0) this.resting = true;
  }

  private spring: Spring | null = null;
  // The distance of the spring past the bound after the last move.
  private x = 0;

  constructor(
    // The coast speed, in px/ms.
    private v: number,
    private readonly options: FlingOptions
  ) {}

  // Runs one frame of `dt` ms from `over` past the bound. The result is the
  // move.
  step(dt: number, over: number) {
    if (this.resting) return 0;
    if (this.spring === null && Math.abs(over) > REST_PX) {
      const v = Math.sign(this.v) === Math.sign(over) ? 0 : this.v;
      this.spring = { from: over, v, t: 0 };
      this.x = over;
    }
    return this.spring === null ? this.coast(dt) : this.springStep(dt);
  }

  private coast(dt: number) {
    if (Math.abs(this.v) < this.options.minV) {
      this.resting = true;
      return 0;
    }
    const move = this.v * dt;
    this.v *= Math.exp(-dt / this.options.tauMs);
    return move;
  }

  private springStep(dt: number) {
    const s = this.spring!;
    s.t += dt;
    const w = 1 / this.options.springMs;
    const b = s.v + w * s.from;
    const decay = Math.exp(-w * s.t);
    const x = (s.from + b * s.t) * decay;
    const v = (s.v - w * b * s.t) * decay;
    const last = this.x;
    // The spring moved it back inside the bound, so it continues as a coast.
    if (Math.sign(x) !== Math.sign(s.from)) {
      this.spring = null;
      this.v = v;
      this.x = 0;
      return x - last;
    }
    if (Math.abs(x) < REST_PX && Math.abs(v) < this.options.minV) {
      this.resting = true;
      this.x = 0;
      return -last;
    }
    this.x = x;
    return x - last;
  }
}

// The moves `d` of a frame. A spring back moves as it is. A coast slows near
// the bounds. When the bounds stop the coast of an axis, that axis stops there.
function move(x: AxisFling, y: AxisFling, d: Point, handlers: FlingHandlers) {
  const coast = { x: x.coasting ? d.x : 0, y: y.coasting ? d.y : 0 };
  if (d.x !== coast.x || d.y !== coast.y) {
    handlers.onTick(d.x - coast.x, d.y - coast.y);
  }
  if (coast.x === 0 && coast.y === 0) return;
  const moved = handlers.coast(coast.x, coast.y);
  x.coasted(coast.x, moved.x);
  y.coasted(coast.y, moved.y);
}

// The result is null when there is no motion: the release was too slow for a
// coast, and the view is within the bounds.
export function startFling(
  v: Point,
  options: FlingOptions,
  handlers: FlingHandlers
): FlingHandle | null {
  const over = handlers.over();
  const coasts = Math.hypot(v.x, v.y) >= options.minReleaseV;
  if (!coasts && Math.abs(over.x) <= REST_PX && Math.abs(over.y) <= REST_PX) {
    return null;
  }
  const x = new AxisFling(coasts ? v.x : 0, options);
  const y = new AxisFling(coasts ? v.y : 0, options);
  let raf: number | null = null;
  let lastT = performance.now();
  function step(now: number) {
    const dt = now - lastT;
    lastT = now;
    const at = handlers.over();
    move(x, y, { x: x.step(dt, at.x), y: y.step(dt, at.y) }, handlers);
    if (x.resting && y.resting) {
      raf = null;
      handlers.onEnd();
      return;
    }
    raf = requestAnimationFrame(step);
  }
  raf = requestAnimationFrame(step);
  return {
    cancel: () => {
      if (raf !== null) cancelAnimationFrame(raf);
      raf = null;
    }
  };
}
