// The controller reads measurements through the port of the host at call time.
// So chartExtents returns the OLD extents during willUpdate, before the render
// writes the new value. It returns the NEW extents during updated(). The pin on
// re-root needs exactly this.

import type { ReactiveController, ReactiveControllerHost } from 'lit';

import {
  chartToScreen,
  fitTo,
  Panning,
  Pinch,
  pinChartPointAtScreen,
  reducedMotion,
  startGlide
} from '@/client/pan-zoom';
import type {
  Extents,
  FitOptions,
  FlingOptions,
  GlideHandle,
  Point,
  ScaleBounds,
  Transform
} from '@/client/pan-zoom';

import { shiftIntoView } from './in-view';
import { nudgeIntoView } from './nudge';

const WHEEL_SETTLE_MS = 200;
// A held pan goes to the URL after the canvas stops, not at each frame of a
// slide, because WebKit throttles replaceState.
const HOLD_SETTLE_MS = 250;

export interface Size {
  width: number;
  height: number;
}

// The areas that a re-root Nudge keeps on the screen, in chart coordinates: the
// Comfort region, and the cores that must stay visible also when the region is
// too large. The most preferred core is first.
export interface Comfort {
  region: Extents;
  cores: Extents[];
}

export interface ViewportMeasurements {
  chartExtents: () => Extents | null;
  canvasSize: () => Size | null;
  canvasRect: () => DOMRect | null;
  // The Comfort region of the current chart, in chart coordinates. A re-root
  // Nudge keeps it on the screen. A missing or null value means no Nudge.
  comfort?: () => Comfort | null;
  // Runs one time after an interactive gesture settles: after a dblclick fit,
  // or at the end of a wheel zoom. The host uses it to write the view state to
  // the URL. The viewport itself knows nothing about URLs.
  onSettle?: () => void;
  // Runs after the canvas origin stops, after a hold shifted the pan.
  onHold?: () => void;
}

export interface ViewportOptions {
  scaleBounds: ScaleBounds;
  wheelZoomK: number;
  fitOptions: FitOptions;
  momentumOptions: FlingOptions;
  dragThresholdPx: number;
  svgMarginPx: number;
}

export class ViewportController implements ReactiveController {
  private _pan: Point = { x: 0, y: 0 };
  private _scale = 1;
  private _panReady = false;
  private _dragging = false;
  // dragMoved stays after mouseup. Only the next mousedown resets it. So the
  // box click handler can stop a root change after a drag.
  private _dragMoved = false;
  private _pendingPinScreen: Point | null = null;
  // Silent pins skip the onSettle call. The reflow after a Generations change
  // uses them. It pins chart (0,0) on the screen, and its caller writes the URL
  // itself after the change applies.
  private _pendingPinSilent = false;
  // A re-root sets this. After the pin applies, a Nudge moves the pan, so the
  // Comfort region is on the screen. Pins of a Generations change leave it off.
  private _pendingNudge = false;
  // The move of the pan by the Nudge of the last pin, on the screen. The
  // Transition ranks the travel without it (takeNudgeShift). A read clears it.
  private _nudgeShift: Point = { x: 0, y: 0 };
  // A restore of the viewport from back or forward. It waits until updated(),
  // and does not change the viewport immediately. The Transition records its
  // FLIP "First" through the live pan and scale in willUpdate of the host. A
  // change on hashchange would record the new viewport and remove the slide.
  // The wait follows the lifecycle of the pin. So a change of Root by back or
  // forward animates as a click does.
  private _pendingPan: Point | null = null;
  private _pendingScale: number | null = null;

  // Drags and flings, within the bounds, and zooms.
  private readonly panning: Panning;
  // A pinch is at rest after its easing stops, as for a wheel burst.
  private readonly pinch = new Pinch({
    onZoom: (factor, at) => this.zoomBy(factor, at),
    onEnd: () => {
      this.panning.zoomEnded();
    }
  });
  private canvas: HTMLElement | null = null;
  // A column next to the canvas (the details dock) moves the canvas origin when
  // it slides or resizes. Each canvas resize shifts the pan by the move of the
  // left edge. So the chart stays in place on the screen. Then the view comes
  // back within its bounds for the new size. The observer runs after the layout
  // and before the paint, so no frame shows the jump.
  private resizeObserver: ResizeObserver | null = null;
  private canvasLeft: number | null = null;
  private holdSettleTimer: ReturnType<typeof setTimeout> | null = null;
  // A pan that moves a selected card into view.
  private glide: GlideHandle | null = null;

  constructor(
    private readonly host: ReactiveControllerHost,
    private readonly measurements: ViewportMeasurements,
    private readonly options: ViewportOptions
  ) {
    host.addController(this);
    this.panning = new Panning(
      {
        view: () => ({ pan: this._pan, scale: this._scale }),
        setView: (t) => {
          this._pan = t.pan;
          this._scale = t.scale;
          this.host.requestUpdate();
        },
        content: (t) => this.contentAt(t),
        screen: () => this.screen(),
        scaleBounds: () => this.scaleBounds(),
        fit: () => this.fitView(),
        onRest: () => {
          this.measurements.onSettle?.();
        }
      },
      {
        fling: options.momentumOptions,
        dragThresholdPx: options.dragThresholdPx,
        zoomSettleMs: WHEEL_SETTLE_MS
      }
    );
  }

  get pan(): Point {
    return this._pan;
  }
  get scale() {
    return this._scale;
  }
  get panReady() {
    return this._panReady;
  }
  get dragging() {
    return this._dragging;
  }
  get dragMoved() {
    return this._dragMoved;
  }
  get hasPendingPin() {
    return this._pendingPinScreen !== null;
  }
  // True when a deferred viewport change waits: a pin or a URL restore.
  // updated() must apply it before the Move plays. It also stops the reflow pin
  // of a Generations change.
  get hasPendingViewport() {
    return (
      this._pendingPinScreen !== null ||
      this._pendingPan !== null ||
      this._pendingScale !== null
    );
  }

  hostConnected() {
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mouseup', this.onMouseUp);
  }

  hostDisconnected() {
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseup', this.onMouseUp);
    this.attachCanvas(null);
    this.cancelMomentum();
    this.panning.dispose();
    if (this.holdSettleTimer !== null) {
      clearTimeout(this.holdSettleTimer);
      this.holdSettleTimer = null;
    }
  }

  // Lets the host restore the scale from the URL before ensureInitialPan
  // calculates the first pin. So chart (0,0) goes to the centre at the zoom of
  // the URL.
  setScale(s: number) {
    this._scale = s;
    this.host.requestUpdate();
  }

  // Lets the host restore the pan from the URL. It sets panReady, so
  // ensureInitialPan does not replace the restored value with a new pin at the
  // canvas centre.
  setPan(p: Point) {
    this._pan = { ...p };
    this._panReady = true;
    this.host.requestUpdate();
  }

  // The restore for back or forward. It keeps the pan and zoom of the URL for
  // applyPendingViewport after the FLIP capture. It does not change them
  // immediately, as setPan and setScale do.
  restoreViewportDeferred(pan: Point | null, scale: number | null) {
    if (pan === null && scale === null) return;
    if (pan !== null) {
      this._pendingPan = { ...pan };
      this._panReady = true;
    }
    if (scale !== null) this._pendingScale = scale;
    this.host.requestUpdate();
  }

  attachCanvas(el: HTMLElement | null) {
    if (this.canvas === el) return;
    if (this.canvas !== null) {
      this.canvas.removeEventListener('wheel', this.onWheel);
      this.canvas.removeEventListener(
        'gesturestart',
        this.pinch.onGestureStart
      );
      this.canvas.removeEventListener(
        'gesturechange',
        this.pinch.onGestureChange
      );
      this.canvas.removeEventListener('gestureend', this.pinch.onGestureEnd);
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.canvas = el;
    if (el !== null) {
      el.addEventListener('wheel', this.onWheel, { passive: false });
      el.addEventListener('gesturestart', this.pinch.onGestureStart);
      el.addEventListener('gesturechange', this.pinch.onGestureChange);
      el.addEventListener('gestureend', this.pinch.onGestureEnd);
      this.canvasLeft = this.measurements.canvasRect()?.left ?? null;
      this.resizeObserver = new ResizeObserver(this.onCanvasResize);
      this.resizeObserver.observe(el);
    }
  }

  private readonly onCanvasResize = () => {
    const held = this.holdOnOriginMove();
    // A card that glides away from the opening dock controls the view during
    // the glide.
    const kept =
      this._panReady && this.glide === null && this.panning.keepWithin();
    if (!held && !kept) return;
    this.host.requestUpdate();
    if (this.holdSettleTimer !== null) clearTimeout(this.holdSettleTimer);
    this.holdSettleTimer = setTimeout(() => {
      this.holdSettleTimer = null;
      this.measurements.onHold?.();
    }, HOLD_SETTLE_MS);
  };

  // Shifts the pan by the move of the left edge of the canvas. The result is
  // true when the edge moved.
  private holdOnOriginMove() {
    const before = this.canvasLeft;
    const after = this.measurements.canvasRect()?.left ?? null;
    this.canvasLeft = after;
    if (before === null || after === null || after === before) return false;
    if (!this._panReady) return false;
    this._pan = { x: this._pan.x + before - after, y: this._pan.y };
    return true;
  }

  // Glides the pan over `ms`, just far enough to show a full card. From the
  // cards at `centers` (`half` their size, in chart units), it uses the card
  // that needs the smallest move. The card must be inside the fit margin and
  // away from the `cover` px that an opening column next to the canvas will
  // take from its left. The result is the index of that card, or null with no
  // canvas to measure.
  showCard(centers: Point[], half: Point, cover: number, ms: number) {
    const best = this.leastShift(centers, half, cover);
    if (best === null) return null;
    const { shift } = best;
    if (shift.x !== 0 || shift.y !== 0) this.glideBy(shift, ms);
    return best.index;
  }

  // The index of the card that showCard would show, without a move of the pan.
  cardInView(centers: Point[], half: Point) {
    return this.leastShift(centers, half, 0)?.index ?? null;
  }

  private leastShift(centers: Point[], half: Point, cover: number) {
    const size = this.measurements.canvasSize();
    if (size === null) return null;
    const m = this.options.fitOptions.marginPx;
    const view = {
      min: { x: cover + m, y: m },
      max: { x: size.width - m, y: size.height - m }
    };
    const scaled = { x: half.x * this._scale, y: half.y * this._scale };
    let best: { index: number; shift: Point } | null = null;
    for (const [index, center] of centers.entries()) {
      const at = this.chartToScreen(center);
      if (at === null) continue;
      const rect = {
        min: { x: at.x - scaled.x, y: at.y - scaled.y },
        max: { x: at.x + scaled.x, y: at.y + scaled.y }
      };
      const shift = shiftIntoView(rect, view);
      if (
        best === null ||
        Math.hypot(shift.x, shift.y) < Math.hypot(best.shift.x, best.shift.y)
      ) {
        best = { index, shift };
      }
    }
    return best;
  }

  private glideBy(shift: Point, ms: number) {
    this.cancelMomentum();
    if (ms <= 0 || reducedMotion()) {
      this._pan = { x: this._pan.x + shift.x, y: this._pan.y + shift.y };
      this.host.requestUpdate();
      this.measurements.onSettle?.();
      return;
    }
    this.glide = startGlide(shift.x, shift.y, ms, {
      onTick: (dx, dy) => {
        this._pan = { x: this._pan.x + dx, y: this._pan.y + dy };
        this.host.requestUpdate();
      },
      onEnd: () => {
        this.glide = null;
        this.measurements.onSettle?.();
      }
    });
  }

  // A Ctrl-click is the right-click of the Mac. It opens the menu of a card,
  // not a pan.
  readonly onMouseDown = (e: MouseEvent) => {
    if (e.button !== 0 || e.ctrlKey) return;
    this.cancelMomentum();
    this.panning.start({ x: e.clientX, y: e.clientY });
    this._dragMoved = false;
  };

  readonly onDblClick = (e: MouseEvent) => {
    // Skips the dblclick fit when the user clicked a person box. That click
    // already selects the person, and must not also reset the viewport.
    const path = e.composedPath();
    if (
      path.some((n) => n instanceof Element && n.classList.contains('node'))
    ) {
      return;
    }
    const extents = this.measurements.chartExtents();
    const size = this.measurements.canvasSize();
    const vbo = this.viewBoxOrigin();
    if (extents === null || size === null || vbo === null) return;
    this.cancelMomentum();
    const next = fitTo(extents, vbo, size, this.options.fitOptions);
    this._pan = next.pan;
    this._scale = next.scale;
    this.host.requestUpdate();
    this.measurements.onSettle?.();
  };

  ensureInitialPan() {
    if (this._panReady) return;
    const size = this.measurements.canvasSize();
    if (size === null || size.width === 0) return;
    const vbo = this.viewBoxOrigin();
    if (vbo === null) return;
    this._pan = pinChartPointAtScreen(
      this._scale,
      { x: 0, y: 0 },
      { x: size.width / 2, y: size.height / 2 },
      vbo
    );
    this.applyNudge(vbo);
    this._panReady = true;
    this.host.requestUpdate();
  }

  // null keeps an earlier pending pin, because the caller could not calculate a
  // new pin. Only a Point that is not null replaces it. `silent` stops onSettle
  // when the pin applies. Reflow pins (after a Generations change) use it,
  // because their caller writes the URL itself.
  beginReroot(
    pinScreen: Point | null,
    opts?: { silent?: boolean; nudge?: boolean }
  ) {
    this.cancelMomentum();
    if (pinScreen !== null) this._pendingPinScreen = pinScreen;
    if (opts?.silent === true) this._pendingPinSilent = true;
    if (opts?.nudge === true) this._pendingNudge = true;
  }

  // Applies every deferred viewport change of this relayout. The URL restore
  // comes first, then the pin. The pin calculates the pan again from a screen
  // point, so it must have priority when both are pending. The host starts the
  // Move only when hasPendingViewport is false. So the Move plays only after
  // these settle.
  applyPendingViewport() {
    this.applyPendingRestore();
    this.applyPendingPin();
  }

  private applyPendingRestore() {
    if (this._pendingPan === null && this._pendingScale === null) return;
    if (this._pendingScale !== null) {
      this._scale = this._pendingScale;
      this._pendingScale = null;
    }
    if (this._pendingPan !== null) {
      this._pan = { ...this._pendingPan };
      this._pendingPan = null;
    }
    this._panReady = true;
    this.host.requestUpdate();
  }

  applyPendingPin() {
    if (this._pendingPinScreen === null) return;
    const vbo = this.viewBoxOrigin();
    if (vbo === null) return;
    this._pan = pinChartPointAtScreen(
      this._scale,
      { x: 0, y: 0 },
      this._pendingPinScreen,
      vbo
    );
    this._pendingPinScreen = null;
    const pinned = this._pan;
    if (this._pendingNudge) this.applyNudge(vbo);
    this._nudgeShift = { x: this._pan.x - pinned.x, y: this._pan.y - pinned.y };
    this._pendingNudge = false;
    const silent = this._pendingPinSilent;
    this._pendingPinSilent = false;
    this.host.requestUpdate();
    if (!silent) this.measurements.onSettle?.();
  }

  private applyNudge(vbo: Point) {
    const comfort = this.measurements.comfort?.() ?? null;
    const chart = this.measurements.chartExtents();
    const size = this.measurements.canvasSize();
    if (comfort === null || chart === null || size === null) return;
    this._pan = nudgeIntoView(
      { pan: this._pan, scale: this._scale },
      {
        region: comfort.region,
        chart,
        cores: comfort.cores,
        root: { x: 0, y: 0 },
        viewBoxOrigin: vbo,
        canvas: size,
        marginPx: this.options.fitOptions.marginPx
      }
    );
  }

  // The screen shift of every card from the Nudge of the last pin. The read
  // forgets it. It is zero unless a Nudge just ran.
  takeNudgeShift(): Point {
    const shift = this._nudgeShift;
    this._nudgeShift = { x: 0, y: 0 };
    return shift;
  }

  chartToScreen(p: Point): Point | null {
    const vbo = this.viewBoxOrigin();
    if (vbo === null) return null;
    return chartToScreen({ pan: this._pan, scale: this._scale }, p, vbo);
  }

  readonly onMouseMove = (e: MouseEvent) => {
    if (!this.panning.move({ x: e.clientX, y: e.clientY })) return;
    if (this._dragMoved) return;
    this._dragMoved = true;
    this._dragging = true;
    this.host.requestUpdate();
  };

  // After the release, a drag flings or springs back within the bounds. When
  // neither moves, it is at rest immediately.
  readonly onMouseUp = () => {
    this.panning.end();
    if (!this._dragging) return;
    // The clear of `dragging` waits. So the CSS class of the canvas stays long
    // enough for the click event on a box to know that a drag just ended.
    setTimeout(() => {
      this._dragging = false;
      this.host.requestUpdate();
    }, 0);
  };

  // attachCanvas attaches this with passive:false, so preventDefault can stop
  // the scroll of the page.
  readonly onWheel = (e: WheelEvent) => {
    if (this.canvas === null) return;
    e.preventDefault();
    if (this.pinch.wheel(e)) return;
    this.pinch.cancel();
    this.glide?.cancel();
    this.glide = null;
    const at = this.toCanvas({ x: e.clientX, y: e.clientY });
    if (at === null) return;
    this.panning.wheel(Math.exp(-e.deltaY * this.options.wheelZoomK), at);
  };

  // The scale bounds. The zoom out stops at a fit of the whole chart, because a
  // smaller chart shows nothing more. Until the chart is known, minScale of the
  // options applies.
  private scaleBounds(): ScaleBounds {
    const { scaleBounds } = this.options;
    const fit = this.fitView();
    return fit === null ? scaleBounds : { ...scaleBounds, minScale: fit.scale };
  }

  // The canvas. Any card can move to its middle after a zoom in, so the edges
  // of the chart can come in as far as half of it.
  private screen() {
    const size = this.measurements.canvasSize();
    if (size === null) return null;
    const half = { x: size.width / 2, y: size.height / 2 };
    return { ...size, reach: { min: half, max: half } };
  }

  // The view of the whole chart, in the centre.
  private fitView() {
    const extents = this.measurements.chartExtents();
    const size = this.measurements.canvasSize();
    const vbo = this.viewBoxOrigin();
    if (extents === null || size === null || vbo === null) return null;
    return fitTo(extents, vbo, size, this.options.fitOptions);
  }

  // The extents of the chart on the screen at `t`, relative to the canvas, with
  // the margin of the fit around them. So a fitted chart just touches its
  // bounds, and cards stay away from the edges of the canvas.
  private contentAt(t: Transform): Extents | null {
    const extents = this.measurements.chartExtents();
    const vbo = this.viewBoxOrigin();
    if (extents === null || vbo === null) return null;
    const min = chartToScreen(t, extents.min, vbo);
    const max = chartToScreen(t, extents.max, vbo);
    const m = this.options.fitOptions.marginPx;
    return {
      min: { x: min.x - m, y: min.y - m },
      max: { x: max.x + m, y: max.y + m }
    };
  }

  // Zooms at a point in client coordinates. The result is false at a zoom
  // limit. It stops the glide of a pan, but not of a pinch.
  private zoomBy(factor: number, at: Point) {
    const on = this.toCanvas(at);
    if (on === null) return true;
    this.cancelPan();
    return this.panning.zoomBy(factor, on);
  }

  private toCanvas(client: Point): Point | null {
    const rect = this.measurements.canvasRect();
    if (rect === null) return null;
    return { x: client.x - rect.left, y: client.y - rect.top };
  }

  private cancelPan() {
    this.panning.stop();
    this.glide?.cancel();
    this.glide = null;
  }

  // Both glides. A new gesture or a re-root stops either.
  private cancelMomentum() {
    this.cancelPan();
    this.pinch.cancel();
  }

  private viewBoxOrigin(): Point | null {
    const extents = this.measurements.chartExtents();
    if (extents === null) return null;
    return {
      x: extents.min.x - this.options.svgMarginPx,
      y: extents.min.y - this.options.svgMarginPx
    };
  }
}
