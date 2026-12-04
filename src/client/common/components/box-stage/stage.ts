// - A drag pans it with the feel of the chart.
// - The wheel and a pinch zoom it. The zoom out stops at the whole picture.
// - A double-click toggles between the whole picture and 100%.
// - The picture stays in place on the screen when the dock next to the viewer
//   moves the edge of the stage.
// - A reveal glides the view to a Box that does not show whole.

import { html } from 'lit';
import type {
  ReactiveController,
  ReactiveControllerHost,
  TemplateResult
} from 'lit';

import {
  fitTo,
  overshoot,
  Panning,
  Pinch,
  reducedMotion,
  startGlide
} from '@/client/common/ui/pan-zoom';
import type {
  GlideHandle,
  Point,
  ScaleBounds,
  Transform,
  Viewport
} from '@/client/common/ui/pan-zoom';
import type { Box } from '@/shared/types';

import { EdgeWatch } from './edge-watch';
import { boxOnStage, shiftInto } from './geometry';

// The zoom out stops at the whole picture (scaleBounds).
const SCALE_BOUNDS: ScaleBounds = { minScale: 0.05, maxScale: 2 };
const WHEEL_ZOOM_K = 0.001;
// After a fit, the picture touches the edges of the stage. The fit is at most
// 100%, unless the viewer gives another limit.
const FIT = { maxScale: 1, marginPx: 0 };
const PANNING = {
  fling: { tauMs: 250, minV: 0.02, minReleaseV: 0.3, springMs: 60 },
  dragThresholdPx: 4,
  zoomSettleMs: 200
};
const ORIGIN: Point = { x: 0, y: 0 };
// A revealed Box stops this far from the edges of the stage.
const REVEAL = { marginPx: 24, ms: 250 };

interface StageParts {
  stage: () => HTMLElement | null;
  // The size of the picture in pixels. It is null until known.
  size: () => Viewport | null;
  // The space at the foot of the stage that the whole picture leaves free, for
  // the floating bar. After a zoom in, the foot of the picture can also move up
  // above it.
  footRoom: () => number;
  maxFit?: number;
}

export interface ViewChange {
  fit: boolean;
  rescale: number;
}

export class PictureStage implements ReactiveController {
  view: Transform | null = null;
  dragging = false;

  private readonly host: ReactiveControllerHost & HTMLElement;
  private readonly parts: StageParts;
  private readonly panning: Panning;
  private readonly pinch: Pinch;
  private readonly edge: EdgeWatch;
  private glide: GlideHandle | null = null;

  constructor(host: ReactiveControllerHost & HTMLElement, parts: StageParts) {
    this.host = host;
    this.parts = parts;
    host.addController(this);
    this.panning = new Panning(
      {
        view: () => this.view,
        setView: (view) => {
          this.setView(view);
        },
        content: (view) => this.content(view),
        screen: () => this.screen(),
        scaleBounds: () => this.scaleBounds(),
        fit: () => this.fitted()
      },
      PANNING
    );
    this.pinch = new Pinch({
      onZoom: (factor, at) => this.zoomBy(factor, at),
      onEnd: () => {
        this.panning.zoomEnded();
      }
    });
    this.edge = new EdgeWatch(
      (dx) => {
        if (this.view === null) return;
        const { pan } = this.view;
        this.setView({ ...this.view, pan: { x: pan.x - dx, y: pan.y } });
      },
      () => {
        this.panning.keepWithin();
      }
    );
  }

  hostConnected() {
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mouseup', this.onMouseUp);
  }

  hostDisconnected() {
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseup', this.onMouseUp);
    this.pinch.cancel();
    this.stopGlide();
    this.panning.dispose();
    this.edge.watch(null);
  }

  hostUpdated() {
    this.edge.watch(this.parts.stage());
  }

  private setView(view: Transform | null) {
    this.view = view;
    this.host.requestUpdate();
  }

  private stageSize(): Viewport | null {
    const stage = this.parts.stage();
    return stage === null
      ? null
      : { width: stage.clientWidth, height: stage.clientHeight };
  }

  // The place of the picture on the stage for the view.
  private content({ pan, scale }: Transform) {
    const size = this.parts.size();
    if (size === null) return null;
    const max = {
      x: pan.x + scale * size.width,
      y: pan.y + scale * size.height
    };
    return { min: pan, max };
  }

  // A picture after a zoom in fills it, except its foot.
  private screen() {
    const size = this.stageSize();
    if (size === null) return null;
    const foot = { x: 0, y: this.parts.footRoom() };
    return { ...size, reach: { min: { x: 0, y: 0 }, max: foot } };
  }

  fitted() {
    const size = this.stageSize();
    const picture = this.parts.size();
    if (size === null || picture === null) return null;
    const extents = {
      min: ORIGIN,
      max: { x: picture.width, y: picture.height }
    };
    const room = { ...size, height: size.height - this.parts.footRoom() };
    const maxScale = this.parts.maxFit ?? FIT.maxScale;
    return fitTo(extents, ORIGIN, room, { ...FIT, maxScale });
  }

  // The scale bounds. The zoom out stops at a fit of the whole picture, because
  // a smaller picture shows nothing more. A small picture with a fit past the
  // usual maximum zoom can still zoom in by the same amount again.
  private scaleBounds(): ScaleBounds {
    const fit = this.fitted();
    if (fit === null) return SCALE_BOUNDS;
    const maxScale = Math.max(SCALE_BOUNDS.maxScale, 2 * fit.scale);
    return { minScale: fit.scale, maxScale };
  }

  toStage(client: Point): Point {
    const rect = this.parts.stage()!.getBoundingClientRect();
    return { x: client.x - rect.left, y: client.y - rect.top };
  }

  // It stops the glide of a pan, but not of a pinch.
  private zoomBy(factor: number, at: Point) {
    this.stopGlide();
    return this.panning.zoomBy(factor, this.toStage(at));
  }

  // Gets a call when the shown picture changes. It makes a new fit on request
  // or when there is no view. Else it scales the view to stay in place on the
  // screen. Null hides the picture.
  placeView(change: ViewChange | null) {
    this.stopGlide();
    if (change === null) {
      this.setView(null);
      return;
    }
    const { view } = this;
    if (change.fit || view === null) {
      this.setView(this.fitted());
    } else if (change.rescale !== 1) {
      this.setView({ ...view, scale: view.scale * change.rescale });
    }
  }

  stopMomentum() {
    this.stopGlide();
    this.panning.stop();
    this.pinch.cancel();
  }

  private stopGlide() {
    this.glide?.cancel();
    this.glide = null;
  }

  // Glides the view at the same zoom until the Box shows whole above the foot of
  // the stage. The picture stays within its usual bounds, so a Box at its edge
  // can stop nearer to the edge of the stage. A Box that shows whole already
  // does not move the view.
  reveal(box: Box) {
    const { view } = this;
    const screen = this.screen();
    if (view === null || screen === null) return;
    const room = { ...screen, height: screen.height - this.parts.footRoom() };
    const want = shiftInto(boxOnStage(box, view), room, REVEAL.marginPx);
    const content = this.content({
      ...view,
      pan: { x: view.pan.x + want.x, y: view.pan.y + want.y }
    });
    if (content === null) return;
    const over = overshoot(content, screen);
    const shift = { x: want.x - over.x, y: want.y - over.y };
    if (Math.abs(shift.x) < 0.5 && Math.abs(shift.y) < 0.5) return;
    this.stopMomentum();
    const moveBy = (dx: number, dy: number) => {
      if (this.view === null) return;
      const { pan } = this.view;
      this.setView({ ...this.view, pan: { x: pan.x + dx, y: pan.y + dy } });
    };
    if (reducedMotion()) {
      moveBy(shift.x, shift.y);
      return;
    }
    this.glide = startGlide(shift.x, shift.y, REVEAL.ms, {
      onTick: moveBy,
      onEnd: () => {
        this.glide = null;
      }
    });
  }

  readonly onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.stopGlide();
    if (this.pinch.wheel(e)) return;
    this.pinch.cancel();
    const at = { x: e.clientX, y: e.clientY };
    this.panning.wheel(Math.exp(-e.deltaY * WHEEL_ZOOM_K), this.toStage(at));
  };

  // Toggles between the whole picture and 100% at the pointer.
  readonly onDblClick = (e: MouseEvent) => {
    const fit = this.fitted();
    if (this.view === null || fit === null) return;
    this.stopMomentum();
    if (Math.abs(this.view.scale - fit.scale) > 1e-3) {
      this.setView(fit);
      return;
    }
    this.zoomBy(1 / this.view.scale, { x: e.clientX, y: e.clientY });
  };

  // A Ctrl-click is the right-click of the Mac. It opens a menu, not a pan. The
  // handler stops a selection start. Then the press would leave the focus at
  // its old place, such as in a field. So the focus moves to the viewer, as for
  // a click.
  readonly onMouseDown = (e: MouseEvent) => {
    if (e.button !== 0 || e.ctrlKey || this.view === null) return;
    e.preventDefault();
    this.host.focus({ preventScroll: true });
    this.stopMomentum();
    this.panning.start({ x: e.clientX, y: e.clientY });
  };

  private readonly onMouseMove = (e: MouseEvent) => {
    if (this.view === null) return;
    if (this.panning.move({ x: e.clientX, y: e.clientY }) && !this.dragging) {
      this.dragging = true;
      this.host.requestUpdate();
    }
  };

  private readonly onMouseUp = () => {
    this.panning.end();
    if (!this.dragging) return;
    this.dragging = false;
    this.host.requestUpdate();
  };

  readonly onGestureStart = (e: Event) => {
    this.pinch.onGestureStart(e);
  };

  readonly onGestureChange = (e: Event) => {
    this.pinch.onGestureChange(e);
  };

  readonly onGestureEnd = (e: Event) => {
    this.pinch.onGestureEnd(e);
  };

  // The stage element of the viewer, with `content` in it. The stage takes
  // the drags, the wheel, the pinches and the double-clicks. A right-click goes
  // to `onContextMenu`.
  render(onContextMenu: (e: MouseEvent) => void, content: TemplateResult) {
    return html`
      <div
        class="stage ${this.dragging ? 'dragging' : ''}"
        @mousedown=${this.onMouseDown}
        @wheel=${this.onWheel}
        @gesturestart=${this.onGestureStart}
        @gesturechange=${this.onGestureChange}
        @gestureend=${this.onGestureEnd}
        @dblclick=${this.onDblClick}
        @contextmenu=${onContextMenu}
      >
        ${content}
      </div>
    `;
  }
}
