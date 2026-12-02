// When a Change follows a Change of the same kind on the same target, the list
// keeps only the newer Change. So five moves of the Box of a Tag show as the
// last move. Many edits of the date of a Fact show as the last edit. Only the
// newest Change can be replaced, and only when both have the same target.
// changes.ts checks the target. This module checks that their kinds go
// together.

import type { ChangeWhat } from '@/common/types';

// True when `next` replaces `last`.
export function replaces(last: ChangeWhat, next: ChangeWhat): boolean {
  if (last.kind !== next.kind) return false;
  switch (next.kind) {
    // A new or moved Tag, a Conversion that moves again, a portrait that a
    // person chooses again.
    case 'tag':
    case 'convert':
    case 'portrait':
      return true;
    // The same Fact edited again: an edit of the same tag that starts from the
    // value of the last Change. Changes do not keep the id of a Fact. An add or
    // a delete of a Fact stays a separate Change. So the edits after an add
    // leave the add in the list.
    case 'fact':
      return (
        last.kind === 'fact' &&
        last.did === 'edit' &&
        next.did === 'edit' &&
        last.tag === next.tag &&
        last.now === next.was
      );
    default:
      return false;
  }
}
