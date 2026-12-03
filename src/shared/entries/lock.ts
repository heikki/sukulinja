// The kind and the owner of a saved Entry stay as saved (ADR-0037). The server
// refuses an edit with this rule. The Entry pane uses the same rule to save a
// new Entry. Thus the two cannot become different.
//
// The owner is in shared/entries/owner. An edit can fill an empty kind, or an
// empty Role of the owner, one time. After that, it also stays.

import { ownerRoles } from './owner';
import type { Named } from './owner';

// True when the Entry `now` has another kind or owner than the Entry `saved`.
// Then the save makes a new Entry.
export function changesLock(saved: Named, now: Named) {
  if (saved.event === null) return false;
  if (now.event !== saved.event) return true;
  const after = ownerRoles(now);
  return ownerRoles(saved).some(
    ({ role, personId }) =>
      personId !== undefined &&
      after.find((a) => a.role === role)?.personId !== personId
  );
}

export const LOCKED =
  "An entry's kind and whom it's about stay as saved: changing them saves a new entry.";

// The Entry pane then lists them again.
export const TREE_CHANGED =
  'The tree has changed since; look at the list again.';
