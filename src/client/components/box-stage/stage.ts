// The pan and zoom of a picture on a stage, for the Scan viewer and the Photo
// viewer.
//
// - A drag pans it with the feel of the chart.
// - The wheel and a pinch zoom it. The zoom out stops at the whole picture.
// - A double-click toggles between the whole picture and 100%.
// - The picture stays in place on the screen when the dock next to the viewer
//   moves the edge of the stage.

import type { ReactiveController, ReactiveControllerHost } from 'lit';

import { fitTo, Panning, Pinch } from '@/client/pan-zoom';
import type {
  Point,
  ScaleBounds,
  Transform,
  Viewport
} from '@/client/pan-zoom';

import { EdgeWatch } from './edge-watch';

// The feel of the chart (VIEWPORT_OPTIONS of tree-view), with space to zoom in
// to the detail of a picture. The zoom out stops at the whole picture
// (scaleBounds).
const SCALE_BOUNDS: ScaleBounds = { minScale: 0.05, maxScale: 2 };
const WHEEL_ZOOM_K = 0.001;
// After a fit, the picture touches the edges of the stage. The fit is at most
// 100%, unless the viewer gives another limit.
const FIT = { maxScale: 1, marginPx: 0 };
// The feel of the chart.
const PANNING = {
  fling: { tauMs: 250, minV: 0.02, minReleaseV: 0.3, springMs: 60 },
  dragThresholdPx: 4,
  zoomSettleMs: 200
};
const ORIGIN: Point = { x: 0, y: 0 };

// The data that the viewer gives to the stage.
export interface StageParts {
  // The element that shows the picture.
  stage: () => HTMLElement | null;
  // The size of the picture in pixels. It is null until known.
  size: () => Viewport | null;
  // The space at the foot of the stage that the whole picture leaves free, for
  // the floating bar. After a zoom in, the foot of the picture can also move up
  // above it.
  footRoom: () => number;
  // The maximum fit of a small picture past 100%. It is 1 by default.
  maxFit?: number;
}

// The change of the view when the shown picture changes: a new fit, or a scale
// by `rescale` to stay in place on the screen.
export interface ViewChange {
  fit: boolean;
  rescale: number;
}

export class PictureStage implements ReactiveController {
  // It is null until the fit of the picture.
  view: Transform | null = null;
  dragging = false;

  private readonly host: ReactiveControllerHost & HTMLElement;
  private readonly parts: StageParts;
  private readonly panning: Panning;
  private readonly pinch: Pinch;
  private readonly edge: EdgeWatch;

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
        content: ({ pan, scale }) => {
          const size = parts.size();
          if (size === null) return null;
          const max = {
            x: pan.x + scale * size.width,
            y: pan.y + scale * size.height
          };
          return { min: pan, max };
        },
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

  // The stage. A picture after a zoom in fills it, except its foot.
  private screen() {
    const size = this.stageSize();
    if (size === null) return null;
    const foot = { x: 0, y: this.parts.footRoom() };
    return { ...size, reach: { min: { x: 0, y: 0 }, max: foot } };
  }

  // The whole picture, above the free space at the foot of the stage.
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

  // Changes a point in client coordinates to a point on the stage.
  toStage(client: Point): Point {
    const rect = this.parts.stage()!.getBoundingClientRect();
    return { x: client.x - rect.left, y: client.y - rect.top };
  }

  // At a point in client coordinates. It stops the glide of a pan, but not of a
  // pinch.
  private zoomBy(factor: number, at: Point) {
    return this.panning.zoomBy(factor, this.toStage(at));
  }

  // Gets a call when the shown picture changes. It makes a new fit on request
  // or when there is no view. Else it scales the view to stay in place on the
  // screen. Null hides the picture.
  placeView(change: ViewChange | null) {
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

  // Both glides. A new gesture stops either.
  stopMomentum() {
    this.panning.stop();
    this.pinch.cancel();
  }

  readonly onWheel = (e: WheelEvent) => {
    e.preventDefault();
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
}
