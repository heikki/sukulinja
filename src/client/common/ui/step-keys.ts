// The moves of the arrow keys through a list, as the Scan viewer and the Photo
// viewer use them. ←/→ move one item. Shift+←/→ moves ten items. Home and End
// (Fn+←/→ on a Mac) go to the first and the last item.
export type Move = -10 | -1 | 1 | 10 | 'first' | 'last';

const MOVES: Record<string, Move> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  Home: 'first',
  End: 'last'
};

const SHIFTED: Record<string, Move> = {
  ArrowLeft: -10,
  ArrowRight: 10
};

// The move of a key press, or null for another key.
export function moveOf(
  e: Pick<KeyboardEvent, 'key' | 'shiftKey'>
): Move | null {
  return (e.shiftKey ? SHIFTED[e.key] : undefined) ?? MOVES[e.key] ?? null;
}

// The index after the move in a list of this length. A move of more than one
// item stops at either end. The result is null when the move has no target.
export function indexAfter(
  move: number | 'first' | 'last',
  at: number,
  length: number
) {
  if (length === 0) return null;
  const to =
    move === 'first'
      ? 0
      : move === 'last'
        ? length - 1
        : Math.min(Math.max(0, at + move), length - 1);
  return to === at ? null : to;
}
