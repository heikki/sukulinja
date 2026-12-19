import { css } from 'lit';

import { currentTargetOf, targetOf } from './event-target';
import type { Point } from './pan-zoom';

// The space between a moved modal and the edge of the window.
const EDGE = 4;

// The distance of each moved modal from its own place. Its own place is the
// centre, or the location of the menu that asked (sl-ask).
const moved = new WeakMap<HTMLDialogElement, Point>();

// The dialogs with listeners that keep them inside the window.
const watched = new WeakSet<HTMLDialogElement>();

interface Range {
  min: number;
  max: number;
}

function clamp(n: number, range: Range) {
  return Math.min(Math.max(n, range.min), range.max);
}

function place(dialog: HTMLDialogElement, at: Point) {
  moved.set(dialog, at);
  dialog.style.setProperty('translate', `${at.x}px ${at.y}px`);
}

// The distances that keep the whole modal in the window. A modal that is
// larger than the window can still move back towards its own place.
function limitsOf(dialog: HTMLDialogElement, at: Point) {
  const box = dialog.getBoundingClientRect();
  function range(now: number, low: number, high: number): Range {
    return {
      min: Math.min(now, now + EDGE - low),
      max: Math.max(now, now - EDGE + high)
    };
  }
  return {
    x: range(at.x, box.left, window.innerWidth - box.right),
    y: range(at.y, box.top, window.innerHeight - box.bottom)
  };
}

// When the window gets smaller or the modal gets larger, the modal moves back
// inside the window. When the modal closes, it goes back to its own place.
// When the modal is off the page, the listeners stop.
function watch(dialog: HTMLDialogElement) {
  watched.add(dialog);
  const sizes = new ResizeObserver(fit);
  function stop() {
    watched.delete(dialog);
    sizes.disconnect();
    window.removeEventListener('resize', fit);
    dialog.removeEventListener('close', close);
  }
  function fit() {
    if (!dialog.isConnected) {
      stop();
      return;
    }
    const at = moved.get(dialog) ?? { x: 0, y: 0 };
    const limits = limitsOf(dialog, at);
    place(dialog, { x: clamp(at.x, limits.x), y: clamp(at.y, limits.y) });
  }
  function close() {
    moved.delete(dialog);
    dialog.style.removeProperty('translate');
    stop();
  }
  sizes.observe(dialog);
  window.addEventListener('resize', fit);
  dialog.addEventListener('close', close);
}

// A modal moves with a drag of its heading row. It stays inside the window.
// A press on a button or a field in the row does not start a drag. The modal
// goes back to its own place at its close, so each open starts there.
//
// Use it as the `pointerdown` listener of the heading row in the dialog.
export function dragModal(e: PointerEvent) {
  if (e.button !== 0) return;
  const row = currentTargetOf(e, HTMLElement);
  const dialog = row.closest('dialog');
  const target = targetOf(e, Element);
  if (dialog === null || target.closest('button, input, select, a') !== null) {
    return;
  }
  const from = { x: e.clientX, y: e.clientY };
  const start = moved.get(dialog) ?? { x: 0, y: 0 };
  const limits = limitsOf(dialog, start);
  row.setPointerCapture(e.pointerId);

  function move(m: PointerEvent) {
    if (dialog === null) return;
    place(dialog, {
      x: clamp(start.x + m.clientX - from.x, limits.x),
      y: clamp(start.y + m.clientY - from.y, limits.y)
    });
  }
  function end() {
    row.removeEventListener('pointermove', move);
    row.removeEventListener('pointerup', end);
    row.removeEventListener('pointercancel', end);
  }
  row.addEventListener('pointermove', move);
  row.addEventListener('pointerup', end);
  row.addEventListener('pointercancel', end);
  if (!watched.has(dialog)) watch(dialog);
}

// The heading row with the class `drag-row` shows a hand. A drag on it does
// not select text, and a touch on it does not scroll the page. The press still
// has its default action, so it takes the focus from a field.
export const dragRowStyles = css`
  .drag-row {
    cursor: grab;
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
  }
`;
