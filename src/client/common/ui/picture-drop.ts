// A drag of files from another app onto a part of the screen: from the Finder,
// or from Apple Photos. Apple Photos promises its files and writes them only
// after the drop. WebKit waits for them, so the drop event then has the files
// as usual.

import { css, html, nothing } from 'lit';
import type { ReactiveController, ReactiveControllerHost } from 'lit';

import { PICTURE_TYPES } from '@/shared/picture-types';

// The browser repeats dragover while the drag is over the element. The mark
// goes when the repeats stop. No event tells of a promise that failed.
const QUIET_MS = 1000;

// A move between two elements in the host also sends dragleave. The next
// dragover comes before this time and keeps the mark.
const LEAVE_MS = 100;

// True during a drag that started in the app. Such a drag of an image can also
// have a file.
let ownDrag = false;

function hasFiles(e: DragEvent) {
  return e.dataTransfer?.types.includes('Files') === true;
}

// The dropped files, without the folders.
function filesOf(e: DragEvent) {
  return [...(e.dataTransfer?.items ?? [])].flatMap((item) => {
    if (item.kind !== 'file') return [];
    if (item.webkitGetAsEntry()?.isDirectory === true) return [];
    const file = item.getAsFile();
    return file === null ? [] : [file];
  });
}

// An open modal in the host has the drag, not the host.
function overModal(e: DragEvent) {
  return e.composedPath().some((on) => on instanceof HTMLDialogElement);
}

// Gives `take` the files that a person drops on the host, while `ready` tells
// that the host can take them. The host shows `renderHint` during the drag. A
// host can be in another host. Then the inner one takes the drag first.
//
// `itemOf` finds the item of the host under the drag, for a host that takes one
// file for an item. `take` gets this item, or null. More than one
// file is never for an item.
export class PictureDrop implements ReactiveController {
  private over = false;
  private item: number | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly host: ReactiveControllerHost & HTMLElement,
    private readonly ready: () => boolean,
    private readonly take: (files: File[], item: number | null) => void,
    private readonly itemOf: (e: DragEvent) => number | null = () => null
  ) {
    host.addController(this);
  }

  hostConnected() {
    this.host.addEventListener('dragover', this.onDragOver);
    this.host.addEventListener('dragleave', this.onDragLeave);
    this.host.addEventListener('drop', this.onDrop);
  }

  hostDisconnected() {
    this.host.removeEventListener('dragover', this.onDragOver);
    this.host.removeEventListener('dragleave', this.onDragLeave);
    this.host.removeEventListener('drop', this.onDrop);
    this.mark(false);
  }

  // The item under the drag, or null.
  get aimed() {
    return this.item;
  }

  private mark(over: boolean, item: number | null = null) {
    clearTimeout(this.timer);
    if (over === this.over && item === this.item) return;
    this.over = over;
    this.item = item;
    this.host.requestUpdate();
  }

  private unmarkAfter(ms: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.mark(false);
    }, ms);
  }

  private takes(e: DragEvent) {
    return hasFiles(e) && !ownDrag && !overModal(e) && this.ready();
  }

  // During the drag, some browsers do not tell the number of files.
  private aim(e: DragEvent) {
    const files = [...(e.dataTransfer?.items ?? [])].filter(
      (i) => i.kind === 'file'
    );
    return files.length > 1 ? null : this.itemOf(e);
  }

  private readonly onDragOver = (e: DragEvent) => {
    const item = this.aim(e);
    if (!this.takes(e)) {
      this.mark(false);
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer !== null) e.dataTransfer.dropEffect = 'copy';
    this.mark(true, item);
    this.unmarkAfter(QUIET_MS);
  };

  private readonly onDragLeave = () => {
    if (this.over) this.unmarkAfter(LEAVE_MS);
  };

  private readonly onDrop = (e: DragEvent) => {
    this.mark(false);
    const item = this.aim(e);
    if (!this.takes(e)) return;
    e.preventDefault();
    e.stopPropagation();
    const files = filesOf(e);
    if (files.length > 0) this.take(files, item);
  };

  // The frame over the host, with the text that tells what a drop does. An item
  // under the drag shows its own mark. The styles are pictureDropStyles.
  renderHint(text: string) {
    if (!this.over || this.item !== null) return nothing;
    return html`<div class="drop-hint"><span>${text}</span></div>`;
  }
}

export const pictureDropStyles = css`
  /* The nearest positioned element sets its size. The drag goes through it. */
  .drop-hint {
    position: absolute;
    inset: 0;
    z-index: 5;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 2px dashed var(--accent);
    border-radius: 8px;
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    pointer-events: none;
  }

  .drop-hint span {
    padding: 0.35rem 0.8rem;
    border-radius: 999px;
    background: var(--card);
    color: var(--fg);
    font-size: 0.875rem;
    box-shadow: 0 1px 6px rgb(0 0 0 / 0.2);
  }
`;

// WebKit opens a dropped file in place of the app when nothing takes the drop.
// This refuses each drop of files that no part of the screen takes. It also
// finds the drags that start in the app, because a PictureDrop does not take
// them.
export function watchDrops() {
  function own(is: boolean) {
    return () => {
      ownDrag = is;
    };
  }
  window.addEventListener('dragstart', own(true), true);
  window.addEventListener('dragend', own(false), true);
  // No dragend comes when the dragged element left the page. The pointer sends
  // no moves during a drag, so a move tells that the drag ended.
  window.addEventListener('pointermove', own(false), true);
  function refuse(e: DragEvent) {
    if (e.defaultPrevented || !hasFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer !== null) e.dataTransfer.dropEffect = 'none';
  }
  window.addEventListener('dragover', refuse);
  window.addEventListener('drop', refuse);
}

// A file picker for Photos takes this `accept`.
export const ACCEPT_PICTURES = [
  ...new Set(Object.values(PICTURE_TYPES)),
  ...Object.keys(PICTURE_TYPES).map((ext) => `.${ext}`)
].join(',');
