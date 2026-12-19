// A drag of a Photo to another place on the Timeline (ADR-0047). The Photo
// goes before the Photo under the pointer, or after it on its right half. A
// place that the date of the Photo does not allow shows as refused, and a drop
// there does nothing. A list of Photos gives each thumbnail the handlers of
// `on` and the class of `mark`.

import type { ReactiveController, ReactiveControllerHost } from 'lit';

import { canMove } from '@/shared/timeline';
import type { PhotoRow } from '@/shared/types';

import { currentTargetOf } from './event-target';

interface Target {
  id: number;
  after: boolean;
  allowed: boolean;
}

// The Photo that the drop puts the dragged Photo before, or null for the end,
// and the index of the drop in the order without the dragged Photo. The result
// is undefined when the drop changes nothing.
function placeOf(order: PhotoRow[], target: Target, dragged: number) {
  const others = order.filter((p) => p.id !== dragged);
  const at = others.findIndex((p) => p.id === target.id);
  if (at < 0) return undefined;
  const to = target.after ? at + 1 : at;
  const now = order.findIndex((p) => p.id === dragged);
  if (to === now) return undefined;
  return { before: others[to]?.id ?? null, to };
}

export class TimelineDrag implements ReactiveController {
  private dragged: number | null = null;
  private target: Target | null = null;

  // `order` is each Photo, in the order of the Timeline. `move` moves the
  // Photo before the other Photo, or last for null.
  constructor(
    private readonly host: ReactiveControllerHost,
    private readonly order: () => PhotoRow[] | null,
    private readonly move: (photoId: number, before: number | null) => void
  ) {
    host.addController(this);
  }

  hostDisconnected() {
    this.dragged = null;
    this.target = null;
  }

  private aim(id: number, after: boolean) {
    const order = this.order();
    const { dragged } = this;
    if (order === null || dragged === null || dragged === id) {
      this.target = null;
      return;
    }
    const target = { id, after, allowed: false };
    const place = placeOf(order, target, dragged);
    target.allowed = place !== undefined && canMove(order, dragged, place.to);
    this.target = target;
  }

  private end() {
    this.dragged = null;
    this.target = null;
    this.host.requestUpdate();
  }

  // The handlers for the thumbnail of the Photo.
  on(photoId: number) {
    return {
      dragstart: (e: DragEvent) => {
        this.dragged = photoId;
        const { dataTransfer: data } = e;
        data?.setData('text/plain', String(photoId));
        if (data !== null) data.effectAllowed = 'move';
        this.host.requestUpdate();
      },
      dragover: (e: DragEvent) => {
        if (this.dragged === null) return;
        const box = currentTargetOf(e, HTMLElement).getBoundingClientRect();
        this.aim(photoId, e.clientX > box.left + box.width / 2);
        const allowed = this.target?.allowed === true;
        if (allowed) e.preventDefault();
        const { dataTransfer: data } = e;
        if (data !== null) data.dropEffect = allowed ? 'move' : 'none';
        this.host.requestUpdate();
      },
      drop: (e: DragEvent) => {
        e.preventDefault();
        const order = this.order();
        const { dragged, target } = this;
        this.end();
        if (order === null || dragged === null || target?.allowed !== true) {
          return;
        }
        const place = placeOf(order, target, dragged);
        if (place !== undefined) this.move(dragged, place.before);
      },
      dragend: () => {
        this.end();
      }
    };
  }

  // The class of the thumbnail: the dragged Photo, or the place of a drop on
  // its left or right side.
  mark(photoId: number) {
    if (photoId === this.dragged) return 'dragged';
    const { target } = this;
    if (target?.id !== photoId) return '';
    if (!target.allowed) return 'drop-refused';
    return target.after ? 'drop-after' : 'drop-before';
  }
}
