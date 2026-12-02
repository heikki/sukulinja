// The keys of the Scan viewer, and the targets of the buttons of its page nav.

import { clampImage } from '@/client/state/places';

// A move through the Images of the Volume: a step of a number of Images, or to
// one end.
export type ImageMove = -10 | -1 | 1 | 10 | 'first' | 'last';

interface Step {
  image?: ImageMove;
  source?: 1 | -1;
}

// ←/→ step through the Images of the Volume, with Shift for ten at a time.
// Home/End (Fn+←/→) go to its ends. ↑/↓ step through the sources of the person.
const STEPS: Record<string, Step> = {
  ArrowLeft: { image: -1 },
  ArrowRight: { image: 1 },
  Home: { image: 'first' },
  End: { image: 'last' },
  ArrowUp: { source: -1 },
  ArrowDown: { source: 1 }
};

const SHIFTED: Record<string, Step> = {
  ArrowLeft: { image: -10 },
  ArrowRight: { image: 10 }
};

// The step of a key press, if any. There is none during the edit of a Box, so a
// stray key does not ask for its save. There is also none during typing, in the
// Image number or at another place, or during a choice in a list.
export function stepOf(e: KeyboardEvent, editing: boolean) {
  if (editing) return null;
  const on = e.composedPath()[0];
  const typing =
    on instanceof HTMLInputElement ||
    on instanceof HTMLTextAreaElement ||
    on instanceof HTMLSelectElement ||
    (on instanceof HTMLElement && on.isContentEditable);
  if (typing) return null;
  return (e.shiftKey ? SHIFTED[e.key] : undefined) ?? STEPS[e.key] ?? null;
}

// The target Image of a move from `image`. The result is null when the move has
// no target: at the end in its direction, or to the last Image before Astia
// gives the count. A step of ten stops at either end and does not fail.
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
