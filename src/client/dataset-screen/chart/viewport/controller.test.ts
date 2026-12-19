import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { fake } from '@test/fake';
import type { ReactiveController, ReactiveControllerHost } from 'lit';

import type { Extents, Point } from '@/client/dataset-screen/chart/build/emit';

import { ViewportController } from './controller';
import type {
  Comfort,
  Size,
  ViewportMeasurements,
  ViewportOptions
} from './controller';

// --- Test infrastructure ---------------------------------------------------

interface TestHost extends ReactiveControllerHost {
  updates: number;
}

function makeHost(): TestHost {
  const host: TestHost = {
    updates: 0,
    updateComplete: Promise.resolve(true),
    addController(_c: ReactiveController) {
      // no-op
    },
    removeController(_c: ReactiveController) {
      // no-op
    },
    requestUpdate() {
      host.updates += 1;
    }
  };
  return host;
}

class FakeMeasurements implements ViewportMeasurements {
  extents: Extents | null = null;
  size: Size | null = null;
  rect: DOMRect | null = null;
  comfortData: Comfort | null = null;
  comfort() {
    return this.comfortData;
  }
  chartExtents() {
    return this.extents;
  }
  canvasSize() {
    return this.size;
  }
  canvasRect() {
    return this.rect;
  }
}

const OPTIONS: ViewportOptions = {
  scaleBounds: { minScale: 0.25, maxScale: 2 },
  wheelZoomK: 0.001,
  fitOptions: { maxScale: 1, marginPx: 24 },
  momentumOptions: { tauMs: 250, minV: 0.02, minReleaseV: 0.3, springMs: 60 },
  dragThresholdPx: 4,
  svgMarginPx: 24
};

const EXTENTS: Extents = {
  min: { x: -200, y: -150 },
  max: { x: 200, y: 150 }
};
const SIZE: Size = { width: 800, height: 600 };
const RECT: DOMRect = {
  left: 0,
  top: 0,
  right: 800,
  bottom: 600,
  width: 800,
  height: 600,
  x: 0,
  y: 0,
  toJSON: () => ({})
};

// Bun has no DOM by default. These stubs give the minimum that the controller
// uses.

let mockNow = 0;
let rafCallbacks: FrameRequestCallback[] = [];
let rafCancels = 0;

function flushRaf() {
  for (const cb of rafCallbacks.splice(0)) cb(mockNow);
}

class FakeElement extends EventTarget {
  classList = { contains: (s: string) => this.classes.includes(s) };
  constructor(private readonly classes: string[]) {
    super();
  }
}

// attachCanvas observes the canvas. controller-hold.test.ts tests the hold that
// it drives.
class FakeResizeObserver {
  observed = 0;
  observe() {
    this.observed += 1;
  }
  disconnect() {
    this.observed = 0;
  }
}

const real = { performance };

beforeEach(() => {
  mockNow = 1000;
  rafCallbacks = [];
  rafCancels = 0;
  const g = globalThis as Record<string, unknown>;
  g.window = {
    addEventListener: () => {
      // no-op
    },
    removeEventListener: () => {
      // no-op
    }
  };
  g.performance = { now: () => mockNow };
  g.requestAnimationFrame = (cb: FrameRequestCallback) => {
    rafCallbacks.push(cb);
    return rafCallbacks.length;
  };
  g.cancelAnimationFrame = () => {
    rafCancels += 1;
  };
  g.Element = FakeElement;
  g.ResizeObserver = FakeResizeObserver;
});

afterEach(() => {
  const g = globalThis as Record<string, unknown>;
  delete g.window;
  g.performance = real.performance;
  delete g.requestAnimationFrame;
  delete g.cancelAnimationFrame;
  delete g.Element;
  delete g.ResizeObserver;
});

function setup(extents: Extents | null = EXTENTS, size: Size | null = SIZE) {
  const host = makeHost();
  const measurements = new FakeMeasurements();
  measurements.extents = extents;
  measurements.size = size;
  measurements.rect = RECT;
  const controller = new ViewportController(host, measurements, OPTIONS);
  return { host, measurements, controller };
}

function mouse(x: number, y: number, button = 0): MouseEvent {
  return fake<MouseEvent>({ clientX: x, clientY: y, button });
}

function wheel(x: number, y: number, deltaY: number): WheelEvent {
  return fake<WheelEvent>({
    clientX: x,
    clientY: y,
    deltaY,
    preventDefault: () => {
      // no-op
    }
  });
}

function dblclickWithPath(path: EventTarget[]): MouseEvent {
  return fake<MouseEvent>({ composedPath: () => path });
}

function fakeCanvas(): HTMLElement {
  return fake<HTMLElement>({
    addEventListener: () => {
      // no-op
    },
    removeEventListener: () => {
      // no-op
    }
  });
}

// --- Tests -----------------------------------------------------------------

describe('drag FSM', () => {
  test('mousedown then sub-threshold move keeps dragging=false', () => {
    const { controller } = setup();
    controller.ensureInitialPan();
    const startPan = { ...controller.pan };
    controller.onMouseDown(mouse(100, 100));
    controller.onMouseMove(mouse(102, 101));
    expect(controller.dragging).toBe(false);
    expect(controller.dragMoved).toBe(false);
    expect(controller.pan).toEqual(startPan);
  });

  test('move past threshold flips dragging and dragMoved; pan tracks delta', () => {
    const { controller } = setup();
    controller.ensureInitialPan();
    const startPan = { ...controller.pan };
    controller.onMouseDown(mouse(100, 100));
    controller.onMouseMove(mouse(110, 105));
    expect(controller.dragging).toBe(true);
    expect(controller.dragMoved).toBe(true);
    expect(controller.pan.x).toBe(startPan.x + 10);
    expect(controller.pan.y).toBe(startPan.y + 5);
  });

  test('subsequent moves accumulate', () => {
    const { controller } = setup();
    controller.ensureInitialPan();
    const startPan = { ...controller.pan };
    controller.onMouseDown(mouse(0, 0));
    controller.onMouseMove(mouse(20, 0));
    controller.onMouseMove(mouse(50, 30));
    expect(controller.pan.x).toBe(startPan.x + 50);
    expect(controller.pan.y).toBe(startPan.y + 30);
  });

  test('mouseup with no movement does not kick off momentum', () => {
    const { controller } = setup();
    controller.onMouseDown(mouse(100, 100));
    controller.onMouseUp();
    expect(rafCallbacks.length).toBe(0);
  });

  test('mouseup after a fast drag kicks off momentum (RAF scheduled)', () => {
    const { controller } = setup();
    controller.onMouseDown(mouse(0, 0));
    mockNow = 1010;
    controller.onMouseMove(mouse(20, 0));
    mockNow = 1020;
    controller.onMouseMove(mouse(60, 0));
    controller.onMouseUp();
    expect(rafCallbacks.length).toBeGreaterThan(0);
  });
});

describe('momentum sample window', () => {
  test('only the last two samples determine release velocity', () => {
    const { controller } = setup();
    controller.onMouseDown(mouse(0, 0));
    mockNow = 1010;
    controller.onMouseMove(mouse(10, 0));
    // Slow middle samples. They would reduce the velocity in an average.
    mockNow = 1110;
    controller.onMouseMove(mouse(11, 0));
    mockNow = 1210;
    controller.onMouseMove(mouse(12, 0));
    // A fast final flick, before the edge of the canvas, so it coasts freely.
    mockNow = 1211;
    controller.onMouseMove(mouse(22, 0));
    const panBeforeMomentum = { ...controller.pan };
    controller.onMouseUp();
    expect(rafCallbacks.length).toBe(1);
    mockNow += 16;
    flushRaf();
    // v = (22-12)/(1211-1210) = 10 px/ms. The first 16ms tick is 160 px before
    // the decay.
    expect(controller.pan.x - panBeforeMomentum.x).toBeCloseTo(160, 0);
    expect(controller.pan.y - panBeforeMomentum.y).toBeCloseTo(0, 6);
  });
});

describe('beginReroot + applyPendingPin', () => {
  test('after rebuild swaps extents, pinned chart point lands on the captured screen point', () => {
    const { controller, measurements } = setup();
    controller.ensureInitialPan();
    const pinScreen: Point = { x: 200, y: 150 };
    controller.beginReroot(pinScreen);
    expect(controller.hasPendingPin).toBe(true);
    measurements.extents = {
      min: { x: -500, y: -400 },
      max: { x: 100, y: 50 }
    };
    controller.applyPendingPin();
    expect(controller.hasPendingPin).toBe(false);
    const resolved = controller.chartToScreen({ x: 0, y: 0 });
    expect(resolved).not.toBeNull();
    if (resolved === null) return;
    expect(resolved.x).toBeCloseTo(pinScreen.x, 6);
    expect(resolved.y).toBeCloseTo(pinScreen.y, 6);
  });

  test('beginReroot(null) preserves any prior pending pin (caller had no fresh point)', () => {
    const { controller } = setup();
    controller.ensureInitialPan();
    controller.beginReroot({ x: 100, y: 100 });
    expect(controller.hasPendingPin).toBe(true);
    controller.beginReroot(null);
    expect(controller.hasPendingPin).toBe(true);
  });

  test('levels-change preservation: Root stays at its current screen position across a rebuild', () => {
    const { controller, measurements } = setup();
    controller.ensureInitialPan();
    const rootScreenBefore = controller.chartToScreen({ x: 0, y: 0 });
    expect(rootScreenBefore).not.toBeNull();
    if (rootScreenBefore === null) return;
    controller.beginReroot(rootScreenBefore);
    measurements.extents = {
      min: { x: -1000, y: -800 },
      max: { x: 1200, y: 900 }
    };
    controller.applyPendingPin();
    const rootScreenAfter = controller.chartToScreen({ x: 0, y: 0 });
    expect(rootScreenAfter).not.toBeNull();
    if (rootScreenAfter === null) return;
    expect(rootScreenAfter.x).toBeCloseTo(rootScreenBefore.x, 6);
    expect(rootScreenAfter.y).toBeCloseTo(rootScreenBefore.y, 6);
  });
});

describe('re-root nudge', () => {
  // vbo = chart min - 24. The Root row is at chart y 0. The region is the Root
  // row and the parent row above.
  const REGION: Extents = {
    min: { x: -100, y: -140 },
    max: { x: 100, y: 70 }
  };
  // Only Root: the core of a Root with no spouses.
  const ROOT_BOX: Extents = {
    min: { x: -55, y: -70 },
    max: { x: 55, y: 70 }
  };
  const TALL: Extents = {
    min: { x: -200, y: -1000 },
    max: { x: 200, y: 1000 }
  };
  const ENDS_BELOW_ROOT: Extents = {
    min: { x: -200, y: -1000 },
    max: { x: 200, y: 150 }
  };

  test('centres the comfort region on an axis the pin would clip', () => {
    const { controller, measurements } = setup(TALL);
    measurements.comfortData = { region: REGION, cores: [ROOT_BOX] };
    controller.ensureInitialPan();
    // Pins Root near the top edge, where the parent row would clip.
    controller.beginReroot({ x: 400, y: 60 }, { nudge: true });
    controller.applyPendingViewport();
    // 210 chart px tall in a 600 px canvas. In the centre, it has 195 px above.
    expect(controller.chartToScreen(REGION.min)?.y).toBeCloseTo(195);
  });

  test('pulls the chart down when it ends above empty canvas', () => {
    const { controller, measurements } = setup(ENDS_BELOW_ROOT);
    measurements.comfortData = { region: REGION, cores: [ROOT_BOX] };
    controller.ensureInitialPan();
    controller.beginReroot({ x: 400, y: 300 }, { nudge: true });
    controller.applyPendingViewport();
    // Nothing is below the Root row, so its bottom edge stops at the bottom
    // margin.
    expect(controller.chartToScreen(ENDS_BELOW_ROOT.max)?.y).toBeCloseTo(576);
  });

  test('leaves the pin alone when everything already fits', () => {
    const { controller, measurements } = setup(TALL);
    measurements.comfortData = { region: REGION, cores: [ROOT_BOX] };
    controller.ensureInitialPan();
    controller.beginReroot({ x: 400, y: 300 }, { nudge: true });
    controller.applyPendingViewport();
    expect(controller.chartToScreen({ x: 0, y: 0 })).toEqual({
      x: 400,
      y: 300
    });
  });

  test('keeps a spouse on screen when the Root row is far too wide', () => {
    // A row thousands of px wide. With only Root in the centre, a spouse 600 px
    // to its left would be off the 800 px canvas, but the pair fits.
    const wide: Extents = {
      min: { x: -4000, y: -1000 },
      max: { x: 1000, y: 1000 }
    };
    const { controller, measurements } = setup(wide);
    measurements.comfortData = {
      region: { min: { x: -3300, y: -140 }, max: { x: 60, y: 70 } },
      cores: [{ min: { x: -600, y: -70 }, max: { x: 55, y: 70 } }]
    };
    controller.ensureInitialPan();
    controller.beginReroot({ x: 400, y: 300 }, { nudge: true });
    controller.applyPendingViewport();
    expect(controller.chartToScreen({ x: -600, y: 0 })?.x).toBeCloseTo(24);
    expect(controller.chartToScreen({ x: 55, y: 0 })?.x).toBeLessThan(776);
  });

  test('a pin without nudge (gen change) is not nudged', () => {
    const { controller, measurements } = setup(TALL);
    measurements.comfortData = { region: REGION, cores: [ROOT_BOX] };
    controller.ensureInitialPan();
    controller.beginReroot({ x: 400, y: 60 }, { silent: true });
    controller.applyPendingViewport();
    expect(controller.chartToScreen({ x: 0, y: 0 })).toEqual({ x: 400, y: 60 });
  });
});

describe('restoreViewportDeferred + applyPendingViewport', () => {
  test('holds pan/scale until applyPendingViewport so the FLIP capture sees the old viewport', () => {
    const { controller } = setup();
    controller.ensureInitialPan();
    const panBefore = { ...controller.pan };
    const scaleBefore = controller.scale;

    controller.restoreViewportDeferred({ x: 123, y: -45 }, 1.5);
    // Deferred. Nothing moves yet, but the pending state stops the Move.
    expect(controller.pan).toEqual(panBefore);
    expect(controller.scale).toBe(scaleBefore);
    expect(controller.hasPendingViewport).toBe(true);

    controller.applyPendingViewport();
    expect(controller.pan).toEqual({ x: 123, y: -45 });
    expect(controller.scale).toBe(1.5);
    expect(controller.hasPendingViewport).toBe(false);
  });

  test('a pending restore counts toward hasPendingViewport but not hasPendingPin', () => {
    const { controller } = setup();
    controller.ensureInitialPan();
    controller.restoreViewportDeferred({ x: 10, y: 20 }, null);
    expect(controller.hasPendingViewport).toBe(true);
    expect(controller.hasPendingPin).toBe(false);
  });

  test('null pan and null scale leave nothing pending', () => {
    const { controller } = setup();
    controller.ensureInitialPan();
    controller.restoreViewportDeferred(null, null);
    expect(controller.hasPendingViewport).toBe(false);
  });
});

describe('wheel zoom', () => {
  test('zooms toward cursor; pan/scale match zoomAt contract', () => {
    // A chart larger than the canvas. So it fills the canvas, and a zoom in
    // turns about the cursor.
    const big: Extents = {
      min: { x: -500, y: -400 },
      max: { x: 500, y: 400 }
    };
    const { controller } = setup(big);
    controller.ensureInitialPan();
    controller.attachCanvas(fakeCanvas());
    const cursor = { x: 600, y: 400 };
    // The chart point under the cursor must stay under the cursor after the
    // zoom.
    const cursorChart = {
      x: (cursor.x - controller.pan.x) / controller.scale + big.min.x - 24,
      y: (cursor.y - controller.pan.y) / controller.scale + big.min.y - 24
    };
    controller.onWheel(wheel(cursor.x, cursor.y, -200));
    const projected = controller.chartToScreen(cursorChart);
    expect(projected).not.toBeNull();
    if (projected === null) return;
    expect(projected.x).toBeCloseTo(cursor.x, 6);
    expect(projected.y).toBeCloseTo(cursor.y, 6);
    expect(controller.scale).toBeGreaterThan(1);
  });

  test('wheel mid-momentum cancels the running momentum', () => {
    const { controller } = setup();
    controller.ensureInitialPan();
    controller.attachCanvas(fakeCanvas());
    controller.onMouseDown(mouse(0, 0));
    mockNow = 1010;
    controller.onMouseMove(mouse(20, 0));
    mockNow = 1020;
    controller.onMouseMove(mouse(60, 0));
    controller.onMouseUp();
    expect(rafCallbacks.length).toBe(1);
    const cancelsBefore = rafCancels;
    controller.onWheel(wheel(400, 300, -100));
    expect(rafCancels).toBeGreaterThan(cancelsBefore);
  });
});

describe('dblclick fit', () => {
  test('fits chart to viewport; pan/scale match fitTo contract', () => {
    const { controller } = setup();
    controller.ensureInitialPan();
    controller.onDblClick(dblclickWithPath([]));
    const chartCenter: Point = {
      x: (EXTENTS.min.x + EXTENTS.max.x) / 2,
      y: (EXTENTS.min.y + EXTENTS.max.y) / 2
    };
    const projected = controller.chartToScreen(chartCenter);
    expect(projected).not.toBeNull();
    if (projected === null) return;
    expect(projected.x).toBeCloseTo(SIZE.width / 2, 6);
    expect(projected.y).toBeCloseTo(SIZE.height / 2, 6);
  });

  test('skips fit when composedPath contains a .node element', () => {
    const { controller } = setup();
    controller.ensureInitialPan();
    const panBefore = { ...controller.pan };
    const scaleBefore = controller.scale;
    const node = new FakeElement(['node']);
    controller.onDblClick(dblclickWithPath([node]));
    expect(controller.pan).toEqual(panBefore);
    expect(controller.scale).toBe(scaleBefore);
  });
});

describe('initial pan', () => {
  test('places Root at canvas center; flips panReady', () => {
    const { controller } = setup();
    expect(controller.panReady).toBe(false);
    controller.ensureInitialPan();
    expect(controller.panReady).toBe(true);
    const rootScreen = controller.chartToScreen({ x: 0, y: 0 });
    expect(rootScreen).not.toBeNull();
    if (rootScreen === null) return;
    expect(rootScreen.x).toBeCloseTo(SIZE.width / 2, 6);
    expect(rootScreen.y).toBeCloseTo(SIZE.height / 2, 6);
  });

  test('nudges the centred Root so a chart ending below it fills the canvas', () => {
    const chart: Extents = {
      min: { x: -200, y: -1000 },
      max: { x: 200, y: 150 }
    };
    const { controller, measurements } = setup(chart);
    measurements.comfortData = {
      region: { min: { x: -100, y: -140 }, max: { x: 100, y: 70 } },
      cores: [{ min: { x: -55, y: -70 }, max: { x: 55, y: 70 } }]
    };
    controller.ensureInitialPan();
    // Nothing is below the Root row, so its bottom edge stops at the bottom
    // margin.
    expect(controller.chartToScreen(chart.max)?.y).toBeCloseTo(576);
  });

  test('idempotent: a second call does not move pan', () => {
    const { controller } = setup();
    controller.ensureInitialPan();
    const panAfterFirst = { ...controller.pan };
    controller.ensureInitialPan();
    expect(controller.pan).toEqual(panAfterFirst);
  });

  test('no-op when canvas size is unavailable', () => {
    const { controller } = setup(EXTENTS, null);
    controller.ensureInitialPan();
    expect(controller.panReady).toBe(false);
  });
});

describe('interactions', () => {
  test('beginReroot mid-drag cancels momentum but leaves drag state alone', () => {
    const { controller } = setup();
    controller.ensureInitialPan();
    controller.onMouseDown(mouse(0, 0));
    mockNow = 1010;
    controller.onMouseMove(mouse(20, 0));
    expect(controller.dragging).toBe(true);
    controller.beginReroot({ x: 100, y: 100 });
    // A re-root in the middle of a drag must not stop the drag. Only mouseup
    // ends it.
    expect(controller.dragging).toBe(true);
    expect(controller.hasPendingPin).toBe(true);
  });

  test('re-root → rebuild → re-root: pending pin uses the latest target', () => {
    const { controller, measurements } = setup();
    controller.ensureInitialPan();
    controller.beginReroot({ x: 100, y: 100 });
    controller.beginReroot({ x: 300, y: 200 });
    measurements.extents = {
      min: { x: -500, y: -400 },
      max: { x: 100, y: 50 }
    };
    controller.applyPendingPin();
    const projected = controller.chartToScreen({ x: 0, y: 0 });
    expect(projected).not.toBeNull();
    if (projected === null) return;
    expect(projected.x).toBeCloseTo(300, 6);
    expect(projected.y).toBeCloseTo(200, 6);
  });
});
