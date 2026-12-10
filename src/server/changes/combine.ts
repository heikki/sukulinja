// When a Change follows a Change of the same kind on the same target, the list
// keeps only the newer Change. So five moves of the Box of a Tag show as the
// last move. Many edits of the date of a Fact show as the last edit. Only the
// newest Change can be replaced, and only when both have the same target.
// changes.ts checks the target. This module checks that their kinds go
// together.

import { PHOTO_DETAILS } from '@/shared/photo-details';
import type { ChangeWhat } from '@/shared/types';

// An add of a Photo takes the first Origin of the Photo, so an add with an
// Origin shows as one Change. The result is the new add, or null when the two
// do not go together. changes.ts checks that the add is recent.
export function addWithOrigin(
  last: ChangeWhat,
  next: ChangeWhat
): ChangeWhat | null {
  if (last.kind !== 'photo' || last.did !== 'add') return null;
  if (last.origin !== undefined) return null;
  if (next.kind !== 'photo' || next.did !== 'origin') return null;
  if (next.was !== null || next.now === null) return null;
  return { ...last, origin: next.now };
}

// The text details of a Photo combine. Another `did` of a Photo, also a new
// one, stays a separate Change.
const TEXTS = new Set<string>(PHOTO_DETAILS);

// The same detail of a Photo changed again, from the value of the last Change.
// So the edits of a title show as one Change.
function textAgain(last: ChangeWhat, next: ChangeWhat) {
  if (last.kind !== 'photo' || next.kind !== 'photo') return false;
  if (!TEXTS.has(next.did) || !('was' in next) || !('now' in last)) {
    return false;
  }
  return last.did === next.did && last.now === next.was;
}

export function replaces(last: ChangeWhat, next: ChangeWhat): boolean {
  if (last.kind !== next.kind) return false;
  switch (next.kind) {
    // A new or moved Tag, a Conversion that moves again, a portrait that a
    // person chooses again.
    case 'tag':
    case 'convert':
    case 'portrait':
      return true;
    // A detail of a Photo changed again.
    case 'photo':
      return textAgain(last, next);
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
