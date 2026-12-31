// Writes a checked edit of an Entry (ADR-0026), one step at a time. Each step
// writes a Change on each Citation that it changes. The Entry module checks the
// edit first, and runs the write inside the transaction of the save.

import type { NewChange } from '@/server/changes/changes';
import { viewerUrl } from '@/shared/image-address';
import type { EntryAt } from '@/shared/operations';
import type { EntryEvent, EntryFields, InEntry } from '@/shared/types';

import { diffed } from './edit-diff';
import type { EntryCitation, openEntries, StoredEntry } from './storage';

interface At {
  volume: string;
  image: number;
}

// A checked edit holds the Entry before the edit. It also holds the people,
// the place, the text, the Event and the fields after the edit. `to` is null
// when the Entry does not move. `text` is undefined when the edit keeps it.
export type CheckedEdit = Omit<StoredEntry, 'event'> & {
  was: EntryCitation[];
  people: InEntry[];
  to: (EntryAt & { volume: string }) | null;
  text: string | null | undefined;
  event: EntryEvent | null;
  wasEvent: EntryEvent | null;
  fields: EntryFields;
};

interface WriteDeps {
  stored: ReturnType<typeof openEntries>;
  changed: (change: NewChange) => void;
  // Stores the Citation of the person for the Entry, with its Change.
  name: (entryId: number, p: InEntry, at: At) => number;
  uncite: (citationId: number) => unknown;
}

export function entryWriter({ stored, changed, name, uncite }: WriteDeps) {
  function relocate(
    entryId: number,
    to: EntryAt & { volume: string },
    kept: EntryCitation[]
  ) {
    const { volumeId, volume, image, fileId, box } = to;
    const page = viewerUrl(volumeId, fileId);
    stored.move(entryId, { page, volumeId, volume, image, fileId, box });
    for (const c of kept) {
      changed({
        on: { citationId: c.id },
        what: { kind: 'move', volume, image }
      });
    }
  }

  function retext(
    entryId: number,
    text: string | null,
    at: At,
    kept: EntryCitation[]
  ) {
    stored.setText(entryId, text);
    for (const c of kept) {
      changed({
        on: { citationId: c.id },
        what: { kind: 'transcribe', volume: at.volume, image: at.image, text }
      });
    }
  }

  // The Citation stays.
  function recast(c: EntryCitation, role: string | null, at: At) {
    stored.setRole(c.id, role);
    changed({
      on: { citationId: c.id },
      what: {
        kind: 'role',
        volume: at.volume,
        image: at.image,
        from: c.role,
        to: role
      }
    });
  }

  // It writes a Change on each of its Citations in `kept`.
  function rekind(
    entryId: number,
    { from, to }: { from: EntryEvent | null; to: EntryEvent | null },
    at: At,
    kept: EntryCitation[]
  ) {
    if (to === null || to === from) return;
    stored.setEvent(entryId, to);
    for (const c of kept) {
      changed({
        on: { citationId: c.id },
        what: { kind: 'event', volume: at.volume, image: at.image, from, to }
      });
    }
  }

  // Writes the checked edit, with the Changes of each step. The Event goes
  // first. Then the new people get their Citations, so the Entry always has a
  // Citation. Then the removed people lose theirs. Then the rest follows.
  return function write(entryId: number, e: CheckedEdit) {
    const { was, people, to, text, event, wasEvent } = e;
    stored.setFields(entryId, e.fields);
    const { added, gone, retyped } = diffed(was, people);
    const kept = was.filter((w) => !gone.includes(w));
    const place = { ...e, image: to?.image ?? e.image };
    rekind(entryId, { from: wasEvent, to: event }, e, kept);
    for (const p of added) name(entryId, p, place);
    for (const w of gone) uncite(w.id);
    if (to !== null) relocate(entryId, to, kept);
    if (text !== undefined && was.some((c) => c.text !== text)) {
      retext(entryId, text, place, kept);
    }
    for (const { w, now } of retyped) recast(w, now.role, place);
  };
}
