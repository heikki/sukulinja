// The kind and the owner of a saved Entry stay as saved (ADR-0037). The server
// refuses an edit with this rule. The Entry pane uses the same rule to save a
// new Entry. Thus the two cannot become different.
//
// The owner is the person or people of its Facts: the child of a baptism, the
// groom and the bride of a marriage, or the one person of a burial or a
// household line. An edit can fill an empty kind, or an empty Role of the
// owner, one time. After that, it also stays.

import type { EntryEvent } from './entry-events';
import type { InEntry } from './operations';

// The kind of an Entry and the people that it names.
export interface Named {
  event: EntryEvent | null;
  people: InEntry[];
}

// The Roles of the owner, each with the person in it. There are none for an
// Entry with no kind. There are also none for a burial or a household line from
// before the rule that allows more names.
export function ownerRoles({ event, people }: Named) {
  function inRole(role: string) {
    return { role, personId: people.find((p) => p.role === role)?.personId };
  }
  if (event === 'CHR') return [inRole('CHIL')];
  if (event === 'MARR') return [inRole('HUSB'), inRole('WIFE')];
  const [only, ...more] = people;
  return event === null || more.length > 0
    ? []
    : [{ role: null, personId: only?.personId }];
}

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

// The reason for a refused save when the tree changed after the lines were
// listed. The Entry pane then lists them again.
export const TREE_CHANGED =
  'The tree has changed since; look at the list again.';
