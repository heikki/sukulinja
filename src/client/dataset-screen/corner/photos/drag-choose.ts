import { html, nothing } from 'lit';
import type { ReactiveController, ReactiveControllerHost } from 'lit';

import type { Readable } from '@/client/common/state/store';
import { currentTargetOf } from '@/client/common/ui/event-target';
import type { Point } from '@/client/common/ui/pan-zoom';

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

// A press must move this far before it is a drag. A smaller move is a click.
const DRAG_PX = 4;

export function isDrag(from: Point, to: Point) {
  return Math.hypot(to.x - from.x, to.y - from.y) >= DRAG_PX;
}

// The rectangle between two corners, in any order.
export function rectOf(a: Point, b: Point): Rect {
  return {
    left: Math.min(a.x, b.x),
    top: Math.min(a.y, b.y),
    right: Math.max(a.x, b.x),
    bottom: Math.max(a.y, b.y)
  };
}

function meets(a: Rect, b: Rect) {
  return (
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
  );
}

// The Photos that the rectangle touches, added to the Photos chosen before the
// drag.
export function chosenByDrag(
  before: ReadonlySet<number>,
  rect: Rect,
  photos: ReadonlyArray<{ id: number; box: Rect }>
) {
  const chosen = new Set(before);
  for (const p of photos) if (meets(rect, p.box)) chosen.add(p.id);
  return chosen;
}

// A point of the pointer in the content of the list, so a scroll of the list
// does not move it.
function pointIn(grid: HTMLElement, e: PointerEvent): Point {
  const at = grid.getBoundingClientRect();
  return {
    x: e.clientX - at.left + grid.scrollLeft,
    y: e.clientY - at.top + grid.scrollTop
  };
}

// A press on the scrollbar of the list is no click and no drag.
function onScrollbar(grid: HTMLElement, e: PointerEvent) {
  const at = grid.getBoundingClientRect();
  return (
    e.clientX - at.left - grid.clientLeft >= grid.clientWidth ||
    e.clientY - at.top - grid.clientTop >= grid.clientHeight
  );
}

// The places of the thumbnails (`button.photo` with `data-id`), in the content
// of the list.
function photoBoxes(grid: HTMLElement) {
  const at = grid.getBoundingClientRect();
  const dx = grid.scrollLeft - at.left;
  const dy = grid.scrollTop - at.top;
  return [...grid.querySelectorAll<HTMLElement>('button.photo')].map((el) => {
    const b = el.getBoundingClientRect();
    return {
      id: Number(el.dataset.id),
      box: {
        left: b.left + dx,
        top: b.top + dy,
        right: b.right + dx,
        bottom: b.bottom + dy
      }
    };
  });
}

interface Choosing {
  chosen: Readable<ReadonlySet<number>>;
  chooseOnly: (photoIds: Iterable<number>) => void;
}

// The drag over the list in the Choose mode. A press that moves becomes a
// drag. The drag draws its rectangle and chooses the Photos in it. Near the
// top or the bottom edge, the list scrolls. A small move stays a click. A
// click on no Photo takes back all the chosen Photos.
export class DragChoose implements ReactiveController {
  private press: {
    from: Point;
    before: ReadonlySet<number>;
    moved: boolean;
    onPhoto: boolean;
  } | null = null;

  // A drag ends with a click, and the click must not take a Photo back. The
  // value stays until the next press.
  dragged = false;

  private lasso: Rect | null = null;

  constructor(
    private readonly host: ReactiveControllerHost,
    private readonly photos: () => Choosing
  ) {
    host.addController(this);
  }

  hostDisconnected() {
    this.press = null;
    this.lasso = null;
  }

  private readonly down = (e: PointerEvent) => {
    this.dragged = false;
    const grid = currentTargetOf(e, HTMLElement);
    if (e.button !== 0 || onScrollbar(grid, e)) return;
    this.press = {
      from: pointIn(grid, e),
      before: this.photos().chosen.get(),
      moved: false,
      onPhoto: e
        .composedPath()
        .some((t) => t instanceof HTMLElement && t.matches('button.photo'))
    };
  };

  private readonly move = (e: PointerEvent) => {
    const { press } = this;
    if (press === null) return;
    const grid = currentTargetOf(e, HTMLElement);
    const to = pointIn(grid, e);
    if (!press.moved) {
      if (!isDrag(press.from, to)) return;
      press.moved = true;
      grid.setPointerCapture(e.pointerId);
    }
    const at = grid.getBoundingClientRect();
    if (e.clientY > at.bottom - 24) grid.scrollTop += 16;
    if (e.clientY < at.top + 24) grid.scrollTop -= 16;
    this.lasso = rectOf(press.from, to);
    this.photos().chooseOnly(
      chosenByDrag(press.before, this.lasso, photoBoxes(grid))
    );
    this.host.requestUpdate();
  };

  private readonly up = () => {
    const { press } = this;
    if (press !== null && !press.moved && !press.onPhoto) {
      this.photos().chooseOnly([]);
    }
    this.dragged = press?.moved ?? false;
    this.press = null;
    this.lasso = null;
    this.host.requestUpdate();
  };

  readonly on = {
    pointerdown: this.down,
    pointermove: this.move,
    pointerup: this.up,
    pointercancel: this.up
  };

  renderLasso() {
    const { lasso } = this;
    if (lasso === null) return nothing;
    return html`<div
      class="lasso"
      style="left: ${lasso.left}px; top: ${lasso.top}px; width: ${lasso.right - lasso.left}px; height: ${lasso.bottom - lasso.top}px"
    ></div>`;
  }
}
