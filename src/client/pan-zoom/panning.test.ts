import { afterEach, beforeEach, expect, test } from 'bun:test';

import { Panning } from './panning';
import type { Point, Transform } from './transform';

// Bun has no DOM, so the test runs the frames and timers.
let frames: FrameRequestCallback[] = [];
let timers: Array<() => void> = [];
let now = 0;
const real = { performance, setTimeout, clearTimeout };

function runFrames() {
  for (let i = 0; i < 500 && frames.length > 0; i++) {
    const next = frames.shift()!;
    now += 16;
    next(now);
  }
}

function runTimers() {
  const due = timers;
  timers = [];
  for (const fn of due) fn();
}

beforeEach(() => {
  frames = [];
  timers = [];
  now = 1000;
  const g = globalThis as Record<string, unknown>;
  g.performance = { now: () => now };
  g.requestAnimationFrame = (cb: FrameRequestCallback) => frames.push(cb);
  g.cancelAnimationFrame = () => {
    frames = [];
  };
  g.setTimeout = (fn: () => void) => timers.push(fn);
  g.clearTimeout = () => {
    timers = [];
  };
});

afterEach(() => {
  const g = globalThis as Record<string, unknown>;
  g.performance = real.performance;
  delete g.requestAnimationFrame;
  delete g.cancelAnimationFrame;
  g.setTimeout = real.setTimeout;
  g.clearTimeout = real.clearTimeout;
});

const BOUNDS = { minScale: 0.5, maxScale: 2 };
const SCREEN = { width: 800, height: 600 };

// Content with the size of the screen at scale 1, with its top left at `pan`.
// Larger, it must fill the screen. Smaller, it must stay fully on the screen.
function setup(pan: Point, scale = 1) {
  let view: Transform = { pan: { ...pan }, scale };
  let rests = 0;
  const panning = new Panning(
    {
      view: () => view,
      setView: (next) => {
        view = next;
      },
      content: (t) => contentAt(t),
      screen: () => SCREEN,
      scaleBounds: () => BOUNDS,
      fit: () => ({ pan: centred(BOUNDS.minScale), scale: BOUNDS.minScale }),
      onRest: () => {
        rests += 1;
      }
    },
    {
      fling: { tauMs: 250, minV: 0.02, minReleaseV: 0.3, springMs: 60 },
      dragThresholdPx: 4,
      zoomSettleMs: 200
    }
  );
  return { view: () => view, panning, rests: () => rests };
}

function contentAt(t: Transform) {
  return {
    min: t.pan,
    max: {
      x: t.pan.x + t.scale * SCREEN.width,
      y: t.pan.y + t.scale * SCREEN.height
    }
  };
}

// The pan that centres the content at `scale`.
function centred(scale: number): Point {
  return {
    x: (SCREEN.width * (1 - scale)) / 2,
    y: (SCREEN.height * (1 - scale)) / 2
  };
}

// Wheel steps with `gap` ms between them, and frames between the steps.
function scroll(panning: Panning, factors: number[], gap: number, at = MID) {
  for (const factor of factors) {
    panning.wheel(factor, at);
    const until = now + gap;
    while (now < until) {
      now += 16;
      frames.shift()?.(now);
    }
  }
}

const MID = { x: 400, y: 300 };

test('a pinch turns about the pointer, however far that carries the content', () => {
  // The content is 1200 × 900. Its right and bottom edges are on the edges of
  // the screen.
  const { view, panning } = setup({ x: -400, y: -300 }, 1.5);
  // A zoom out around the top left shows the right side of the screen.
  panning.zoomBy(0.8, { x: 0, y: 0 });
  expect(contentAt(view()).max.x).toBeCloseTo(640, 6);
});

test('a pinch stops at the scale bounds', () => {
  const { view, panning } = setup(centred(1.9), 1.9);
  panning.zoomBy(2, MID);
  expect(view().scale).toBe(BOUNDS.maxScale);
});

test('a zoom ending rests where it is, out of bounds or not', () => {
  const { view, panning, rests } = setup({ x: 100, y: 0 });
  panning.zoomEnded();
  expect(frames).toHaveLength(0);
  expect(view().pan.x).toBe(100);
  expect(rests()).toBe(1);
});

test('a drag let go with the content left past the bounds springs it back', () => {
  // The content is 100 px from the right of the screen, as after a zoom.
  const { view, panning } = setup({ x: 100, y: 0 });
  panning.start({ x: 0, y: 0 });
  now += 100;
  panning.move({ x: -10, y: 0 });
  // A zoom back in follows the pointer.
  expect(view().pan.x).toBe(90);
  now += 100;
  panning.move({ x: -10, y: 0 });
  panning.end();
  runFrames();
  expect(view().pan.x).toBeCloseTo(0, 6);
});

test('a drag past an edge stretches, and let go springs back', () => {
  // The content is 1200 wide, with 200 px of it outside each side.
  const { view, panning } = setup(centred(1.5), 1.5);
  panning.start({ x: 0, y: 0 });
  now += 100;
  panning.move({ x: 300, y: 0 });
  const left = view().pan.x;
  expect(left).toBeGreaterThan(0);
  expect(left).toBeLessThan(100);
  now += 100;
  panning.move({ x: 300, y: 0 });
  panning.end();
  runFrames();
  expect(view().pan.x).toBeCloseTo(0, 6);
});

test('a fling eases to rest at an edge, never past it', () => {
  const { view, panning, rests } = setup(centred(1.5), 1.5);
  panning.start({ x: 0, y: 0 });
  now += 16;
  panning.move({ x: 20, y: 0 });
  now += 16;
  panning.move({ x: 100, y: 0 });
  panning.end();
  for (let i = 0; i < 500 && frames.length > 0; i++) {
    now += 16;
    frames.shift()!(now);
    expect(view().pan.x).toBeLessThanOrEqual(0);
  }
  expect(view().pan.x).toBe(0);
  expect(rests()).toBe(1);
});

test('a wheel zoom eases out to maxScale, never past it', () => {
  const { view, panning } = setup(centred(1.5), 1.5);
  let last = view().scale;
  for (let i = 0; i < 40; i++) {
    scroll(panning, [1.1], 16);
    expect(view().scale).toBeLessThanOrEqual(BOUNDS.maxScale);
    expect(view().scale).toBeGreaterThanOrEqual(last);
    last = view().scale;
  }
  expect(view().scale).toBe(BOUNDS.maxScale);
  runTimers();
  expect(frames).toHaveLength(0);
});

test("a trackpad's momentum slows to rest at the limit", () => {
  const { view, panning } = setup(centred(1.7), 1.7);
  // The steps become smaller, but not evenly.
  const steps = [1.06, 1.05, 1.055, 1.03, 1.035, 1.015, 1.018, 1.006, 1.007];
  for (const factor of steps) {
    const before = view().scale;
    scroll(panning, [factor], 16);
    expect(view().scale).toBeLessThanOrEqual(BOUNDS.maxScale);
    // Each step gets less of its zoom as the limit comes nearer.
    expect(view().scale / before).toBeLessThanOrEqual(factor);
  }
  runTimers();
  expect(frames).toHaveLength(0);
});

test('a wheel zoom past the bounds goes on, and stays once it stops', () => {
  // Its right and bottom edges are on the edges of the screen. A zoom out
  // around the top left shows the space past them.
  const { view, panning, rests } = setup({ x: -400, y: -300 }, 1.5);
  scroll(panning, [0.95, 0.95, 0.95], 16, { x: 0, y: 0 });
  // Nothing stops it during the zoom. It turns only about the pointer.
  expect(contentAt(view()).max.x).toBeCloseTo(800 * 0.95 ** 3, 6);
  expect(rests()).toBe(0);
  runTimers();
  expect(frames).toHaveLength(0);
  expect(contentAt(view()).max.x).toBeCloseTo(800 * 0.95 ** 3, 6);
  expect(rests()).toBe(1);
});

test('a wheel within bounds sets nothing going', () => {
  const { panning } = setup(centred(1.5), 1.5);
  panning.wheel(1.1, MID);
  expect(frames).toHaveLength(0);
});

test('zoomBy says whether it zoomed, not at a limit', () => {
  const { panning } = setup(centred(1.5), 1.5);
  expect(panning.zoomBy(1.2, MID)).toBe(true);
  expect(panning.zoomBy(1.5, MID)).toBe(true);
  expect(panning.zoomBy(1.1, MID)).toBe(false);
});

test('a wheel zoom turns about the pointer', () => {
  const { view, panning } = setup(centred(0.8), 0.8);
  scroll(panning, [0.95], 16, { x: 300, y: 250 });
  const after = view();
  const k = after.scale / 0.8;
  const before = centred(0.8);
  expect((after.pan.x - k * before.x) / (1 - k)).toBeCloseTo(300, 6);
  expect((after.pan.y - k * before.y) / (1 - k)).toBeCloseTo(250, 6);
});

test('a scroll reaching a limit rests at once, its momentum spent', () => {
  // Its right and bottom edges are on the edges of the screen.
  const { view, panning, rests } = setup({ x: -400, y: -300 }, 1.5);
  // A zoom out around the top left goes past the edges, down to minScale.
  for (let i = 0; i < 60 && view().scale > BOUNDS.minScale; i++) {
    panning.wheel(0.9, { x: 0, y: 0 });
  }
  expect(view().scale).toBe(BOUNDS.minScale);
  // The next step has nothing to zoom. The view stops without a wait for the
  // end of the wheel.
  panning.wheel(0.95, { x: 0, y: 0 });
  expect(timers).toHaveLength(0);
  expect(rests()).toBe(1);
  // Continued momentum changes nothing.
  const at = view();
  for (const factor of [0.97, 0.98, 0.99]) {
    panning.wheel(factor, { x: 0, y: 0 });
  }
  expect(view()).toBe(at);
  expect(frames).toHaveLength(0);
  expect(rests()).toBe(1);
});

// A screen that the test resizes, and its fit of content with the start size of
// the screen at scale 1.
function resizable(pan: Point, scale: number) {
  let screen = { ...SCREEN };
  let view: Transform = { pan, scale };
  function fit() {
    const s = Math.min(screen.width / 800, screen.height / 600);
    return {
      pan: {
        x: (screen.width - 800 * s) / 2,
        y: (screen.height - 600 * s) / 2
      },
      scale: s
    };
  }
  const panning = new Panning(
    {
      view: () => view,
      setView: (next) => {
        view = next;
      },
      content: (t) => contentAt(t),
      screen: () => screen,
      scaleBounds: () => ({ minScale: fit().scale, maxScale: 4 }),
      fit
    },
    {
      fling: { tauMs: 250, minV: 0.02, minReleaseV: 0.3, springMs: 60 },
      dragThresholdPx: 4,
      zoomSettleMs: 200
    }
  );
  // As a ResizeObserver gives the first size of the screen.
  panning.keepWithin();
  return {
    view: () => view,
    panning,
    fit,
    resize: (width: number, height: number) => {
      screen = { width, height };
      return panning.keepWithin();
    }
  };
}

test('a screen growing past content zoomed in brings it back within bounds', () => {
  // The content is 1200 × 900 on 800 × 600. Its right and bottom edges are on
  // the edges of the screen.
  const { view, resize } = resizable({ x: -400, y: -300 }, 1.5);
  expect(resize(1000, 600)).toBe(true);
  // The content still fills the wider screen.
  expect(contentAt(view()).max.x).toBeCloseTo(1000, 6);
  expect(contentAt(view()).min.x).toBeLessThanOrEqual(1e-6);
});

test('a fitted view is fitted anew when the screen changes size', () => {
  const { view, resize, fit } = resizable({ x: 0, y: 0 }, 1);
  resize(1000, 900);
  expect(view()).toEqual(fit());
  resize(400, 600);
  expect(view()).toEqual(fit());
});

test('a view within bounds is left alone', () => {
  const { view, resize } = resizable({ x: -100, y: -100 }, 1.5);
  const before = view();
  expect(resize(820, 600)).toBe(false);
  expect(view()).toBe(before);
});

test('a drag going on is left alone', () => {
  const { view, panning, resize } = resizable({ x: -400, y: -300 }, 1.5);
  panning.start({ x: 0, y: 0 });
  const before = view();
  expect(resize(1000, 600)).toBe(false);
  expect(view()).toBe(before);
});
