// Changes a trackpad pinch from either engine into a zoom at the pointer. The
// zoom slows to a stop after the release.
//
// - WebKit (Safari, the WKWebView of the app) sends gesture events with a
//   `scale` from 1, then an end. The release starts a glide, as momentum pan
//   does for a flick.
// - Chromium sends ctrl+wheel with small deltas and no end. The zoom follows
//   the deltas with a small delay. So when they stop, it slows into place with
//   no release.

import { startMomentumPan } from './momentum';
import type { MomentumHandle, MomentumOptions } from './momentum';
import type { Point } from './transform';

export interface PinchOptions {
  // The log-zoom for each unit of deltaY of a ctrl+wheel.
  wheelK: number;
  // The largest ctrl+wheel step. So a ctrl+wheel of a mouse (deltas near 100)
  // does not jump.
  maxWheelDelta: number;
  // The delay of the zoom of a ctrl+wheel pinch after its deltas. Each frame
  // closes the gap by 1 - e^(-frame / wheelEaseMs).
  wheelEaseMs: number;
  // The glide, with its velocity in log-zoom per ms.
  momentum: MomentumOptions;
  // The approximate maximum that a glide adds, as a zoom factor. A glide adds
  // about release speed × tauMs. Without this limit, a fast pinch would go to
  // the zoom limit.
  maxGlide: number;
}

// The feel that the chart and the Scan viewer share.
const PINCH_OPTIONS: PinchOptions = {
  wheelK: 0.01,
  maxWheelDelta: 25,
  wheelEaseMs: 90,
  momentum: { tauMs: 100, minV: 0.0001, minReleaseV: 0.0008 },
  maxGlide: 1.4
};

interface PinchHandlers {
  // Zooms by `factor` around `at`, in client coordinates. The result is false
  // when the view is at its zoom limit. Then a glide or an easing ends there,
  // so the view is at rest immediately.
  onZoom: (factor: number, at: Point) => boolean;
  // Gets a call at the end of the pinch and its easing. A cancel does not call
  // it.
  onEnd?: () => void;
}

interface GestureEvent extends UIEvent {
  scale: number;
  clientX: number;
  clientY: number;
}

// A remaining zoom of a ctrl+wheel pinch below this applies immediately.
const EASE_DONE = 1e-4;

interface Sample {
  t: number;
  log: number;
}

export class Pinch {
  // The last applied scale of the gesture, so each change zooms by the step.
  private gestureScale = 1;
  // The log-zoom of this pinch until now. The last two samples give the release
  // speed.
  private log = 0;
  private samples: Sample[] = [];
  private at: Point = { x: 0, y: 0 };
  private glide: MomentumHandle | null = null;
  // The log-zoom of a ctrl+wheel pinch that is not applied yet, and its easing
  // frame.
  private aim = 0;
  private easing: number | null = null;
  private lastFrame = 0;

  constructor(
    private readonly handlers: PinchHandlers,
    private readonly options: PinchOptions = PINCH_OPTIONS
  ) {}

  // preventDefault stops a zoom of the page by WebKit.
  readonly onGestureStart = (e: Event) => {
    e.preventDefault();
    this.begin();
    this.gestureScale = 1;
  };

  readonly onGestureChange = (e: Event) => {
    e.preventDefault();
    const pinch = e as GestureEvent;
    if (pinch.scale <= 0) return;
    this.step(Math.log(pinch.scale / this.gestureScale), pinch);
    this.gestureScale = pinch.scale;
  };

  readonly onGestureEnd = (e: Event) => {
    e.preventDefault();
    this.release();
  };

  // Uses a ctrl+wheel as a pinch step. The result is false for a plain wheel.
  wheel(e: WheelEvent) {
    if (!e.ctrlKey) return false;
    this.glide?.cancel();
    this.glide = null;
    const max = this.options.maxWheelDelta;
    this.aim -= Math.min(max, Math.max(-max, e.deltaY)) * this.options.wheelK;
    this.at = { x: e.clientX, y: e.clientY };
    if (this.easing === null) {
      this.lastFrame = performance.now();
      this.easing = requestAnimationFrame(this.ease);
    }
    return true;
  }

  // Stops a pinch, its glide or its easing, for a new gesture.
  cancel() {
    this.glide?.cancel();
    this.glide = null;
    if (this.easing !== null) cancelAnimationFrame(this.easing);
    this.easing = null;
    this.aim = 0;
  }

  // One frame of a ctrl+wheel pinch as it moves to its target.
  private readonly ease = (now: number) => {
    const dt = Math.max(0, now - this.lastFrame);
    this.lastFrame = now;
    const close = 1 - Math.exp(-dt / this.options.wheelEaseMs);
    const step = Math.abs(this.aim) < EASE_DONE ? this.aim : this.aim * close;
    this.aim -= step;
    const zoomed = step === 0 || this.handlers.onZoom(Math.exp(step), this.at);
    if (this.aim === 0 || !zoomed) {
      this.easing = null;
      this.aim = 0;
      this.handlers.onEnd?.();
      return;
    }
    this.easing = requestAnimationFrame(this.ease);
  };

  private begin() {
    this.cancel();
    this.log = 0;
    this.samples = [];
  }

  private step(dlog: number, at: { clientX: number; clientY: number }) {
    this.at = { x: at.clientX, y: at.clientY };
    this.log += dlog;
    this.samples = [
      ...this.samples.slice(-1),
      { t: performance.now(), log: this.log }
    ];
    this.handlers.onZoom(Math.exp(dlog), this.at);
  }

  // One axis of momentum pan moves the log-zoom.
  private release() {
    const [prev, last] = this.samples;
    const dt = prev === undefined || last === undefined ? 0 : last.t - prev.t;
    const speed = dt > 0 ? (last!.log - prev!.log) / dt : 0;
    const { momentum, maxGlide } = this.options;
    const max = Math.log(maxGlide) / momentum.tauMs;
    const v = Math.min(max, Math.max(-max, speed));
    this.glide = startMomentumPan(v, 0, momentum, {
      onTick: (dlog) => {
        if (this.handlers.onZoom(Math.exp(dlog), this.at)) return;
        this.glide?.cancel();
        this.glide = null;
        this.handlers.onEnd?.();
      },
      onEnd: () => {
        this.glide = null;
        this.handlers.onEnd?.();
      }
    });
    if (this.glide === null) this.handlers.onEnd?.();
  }
}
