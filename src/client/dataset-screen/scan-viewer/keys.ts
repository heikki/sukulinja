import { clampImage } from '@/client/common/state/viewer/places';
import { moveOf } from '@/client/common/ui/step-keys';
import type { Move } from '@/client/common/ui/step-keys';

export type ImageMove = Move;

interface Step {
  image?: ImageMove;
  source?: 1 | -1;
}

// ←/→ step through the Images of the Volume, with Shift for ten at a time.
// Home/End (Fn+←/→) go to its ends. ↑/↓ step through the sources of the person.
const SOURCES: Record<string, Step> = {
  ArrowUp: { source: -1 },
  ArrowDown: { source: 1 }
};

function inPane(on: EventTarget) {
  return on instanceof HTMLElement && on.localName === 'sl-scan-entry';
}

function typing(on: EventTarget | undefined) {
  return (
    on instanceof HTMLInputElement ||
    on instanceof HTMLTextAreaElement ||
    on instanceof HTMLSelectElement ||
    (on instanceof HTMLElement && on.isContentEditable)
  );
}

// The step of a key press, if any. During the edit of a Box, only the steps
// through the Images remain. A step to another source would ask for the save of
// the Box. A key in the Entry pane does not step. There is no step during
// typing, in the Image number or at another place, or during a choice in a
// list.
export function stepOf(e: KeyboardEvent, editing: boolean) {
  const path = e.composedPath();
  if (editing && path.some(inPane)) return null;
  if (typing(path[0])) return null;
  const image = moveOf(e);
  if (image !== null) return { image };
  return editing ? null : (SOURCES[e.key] ?? null);
}

// The result is null when the move has no target: at the end in its direction,
// or to the last Image before Astia gives the count. A step of ten stops at
// either end and does not fail.
export function imageAfter(
  move: ImageMove,
  image: number,
  count: number | null
) {
  const to =
    move === 'first'
      ? 1
      : move === 'last'
        ? count
        : clampImage(image + move, count);
  return to === image ? null : to;
}
