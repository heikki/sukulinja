import { easeOutCubic } from '@/client/shared/ui/pan-zoom';

// The duration of the open or close of the dock. A pan at the same time has the
// same duration and easing, so the two move together.
export const SLIDE_MS = 200;

// The slide of a painted width, for a dock or a pane that opens or closes. Each
// frame gives the width to `paint` in whole pixels. So the canvas origin and a
// held pan move together.
export class WidthSlide {
  private frame: number | null = null;
  private readonly paint: (px: number) => void;

  constructor(paint: (px: number) => void) {
    this.paint = paint;
  }

  get running() {
    return this.frame !== null;
  }

  start(from: number, to: number) {
    this.stop();
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / SLIDE_MS);
      this.paint(Math.round(from + (to - from) * easeOutCubic(t)));
      this.frame = t < 1 ? requestAnimationFrame(step) : null;
    };
    this.frame = requestAnimationFrame(step);
  }

  stop() {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
  }
}
