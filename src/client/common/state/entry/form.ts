// The form of the pending Entry (ADR-0026, ADR-0033). The Entry pane changes
// the Entry only through it, and shows what it tells: the lines with their
// boxes, the fields that the app cannot read, the locked kind and owner, what
// the Entry still needs, and who can fill a Role. So each rule of the pane has
// one place, and the tests reach it without the pane.

import { computed } from '@lit-labs/signals';
import type { Signal } from '@lit-labs/signals';

import type { InEntry } from '@/client/common/data/dataset-api';
import type { FamilyIndices } from '@/client/common/state/people/tree';
import type { Readable } from '@/client/common/state/store';
import { eventRoles } from '@/shared/entries/events';
import { changesLock } from '@/shared/entries/lock';
import { citingHere, NO_KIND, NO_ONE } from '@/shared/entries/naming';
import type { Offer } from '@/shared/entries/offers';
import { ownerRoles } from '@/shared/entries/owner';
import type {
  Box,
  EntryEvent,
  Newcomer,
  PersonName,
  VolumeCitation
} from '@/shared/types';

import { shownLines, unreadFields } from './lines';
import type { EntryLine, entryLines, TypedFields } from './lines';
import { withChild, withEvent } from './people';
import { roleChoice } from './role-choices';
import type { RoleChoice } from './role-choices';

// An unsaved Entry (ADR-0026), new or a changed Entry of the source. It has:
//
// - its Event, which is null until a person chooses one (ADR-0033);
// - its people, each in their Role when its Event has Roles;
// - its text and its typed fields;
// - the pressed boxes on the lines of its changes to the tree, by lineKey;
// - the named people that are not in the tree yet, which the save makes.
//
// During an edit, its kind and owner show as saved until a person presses their
// Change… (`unlocked`, ADR-0037).
export interface PendingCite {
  event: EntryEvent | null;
  people: InEntry[];
  text: string;
  fields: TypedFields;
  ticks: Record<string, boolean>;
  newcomers: Newcomer[];
  unlocked?: Lock[];
}

export type Lock = 'kind' | 'owner';

// The Entry of the source at the start of the edit. It has its people by their
// Citation, its text, and its Box. The Box is on the shown Image, unless
// `image` gives another Image.
export interface EntryEdit {
  entryId: number;
  event: EntryEvent | null;
  was: Array<InEntry & { citationId: number }>;
  text: string;
  box: Box;
  image?: number;
}

export interface PendingAt {
  volumeId: string;
  volume: string;
  image: number;
  box: Box;
}

// An unsaved change in the Scan viewer. There are three kinds:
//
// - 'place': the entry of a Church-book reference is at the Box. Its Conversion
//   makes it an Entry (ADR-0016). Then the pane names its people and fields as
//   for an edit. `named` are its start people: all people that cite the record.
// - 'new': a new Entry at the Box on the shown Image, with a Citation for each
//   named person, with a source or none (ADR-0026).
// - 'edit': the new form of the Entry of the source. Its Box, people and words
//   change in one save (ADR-0026).
export type PendingChange =
  | (PendingAt & {
      kind: 'place';
      cite: PendingCite;
      named: number[];
      recordKey: string;
    })
  | (PendingAt & { kind: 'new'; cite: PendingCite })
  | (PendingAt & { kind: 'edit'; cite: PendingCite; editing: EntryEdit });

// The locked parts of an edited Entry (ADR-0037). They show as saved until a
// person presses their Change…. `owner` gives each Role of the saved owner
// with its person. It is empty when the owner is not locked. An empty kind is
// a choice, as in an edit, so it is not locked.
export interface Locks {
  kind: boolean;
  owner: Array<{ role: string | null; personId: number | undefined }>;
}

export interface EntryForm {
  // The people that cannot be named in it. These are people with a Citation
  // that links its Image and is not of the current Entry, because the server
  // refuses them. Named people are also in it. But a named person with no Role,
  // in a Book with Roles, can still get one.
  notNamable: Readable<Set<number>>;
  setEvent: (event: EntryEvent) => void;
  setText: (text: string) => void;
  setField: (key: keyof TypedFields, text: string) => void;
  setTick: (key: string, on: boolean) => void;
  offers: Readable<Offer[]>;
  // The offers, each with its box as it shows.
  lines: Readable<EntryLine[]>;
  // The typed fields that the save would refuse.
  unread: Readable<ReadonlySet<keyof TypedFields>>;
  locks: Readable<Locks>;
  // What the Entry still needs before a save, in words, or null.
  missing: Readable<string | null>;
  // Who can fill the Role now.
  choicesFor: (role: string | null) => RoleChoice;
  // Names the person in the Role. The child of a baptism brings their parents
  // from the tree, in place of the earlier parents.
  name: (personId: number, role: string | null) => void;
  setInEntry: (person: InEntry) => void;
  // The save makes the person. The result is the number for them (below zero).
  nameNew: (name: PersonName) => number;
  setPeople: (people: InEntry[]) => void;
  drop: (personId: number) => void;
  unlock: (lock: Lock) => void;
  // True when the save makes a new Entry, because its kind or owner changed.
  anew: Readable<boolean>;
}

// True when the save of the edited Entry makes a new Entry, because its kind or
// owner changed (ADR-0037).
export function isAnew(change: PendingChange) {
  if (change.kind !== 'edit') return false;
  const { editing, cite } = change;
  return changesLock({ event: editing.event, people: editing.was }, cite);
}

// What the Entry still needs before a save: its kind when `needsEvent` is
// true, and someone in it. The result is null when it has them.
export function missingOf(cite: PendingCite, needsEvent = true) {
  if (needsEvent && cite.event === null) return NO_KIND;
  return cite.people.length === 0 ? NO_ONE : null;
}

// True when a part of the edited Entry shows as saved, because its Change… is
// not pressed (ADR-0037).
function lockedIn(change: PendingChange, lock: Lock) {
  if (change.kind !== 'edit') return false;
  if (change.cite.unlocked?.includes(lock) === true) return false;
  return lock === 'owner' || change.editing.event !== null;
}

function locksOf(change: PendingChange | null): Locks {
  if (change?.kind !== 'edit') return { kind: false, owner: [] };
  const { editing } = change;
  const owner = lockedIn(change, 'owner')
    ? ownerRoles({ event: editing.event, people: editing.was })
    : [];
  return { kind: lockedIn(change, 'kind'), owner };
}

interface FormDeps {
  lines: ReturnType<typeof entryLines>;
  tree: () => FamilyIndices;
  citations: Readable<VolumeCitation[] | null | 'failed'>;
  // Asks for the lines of the changed Entry.
  refresh: () => void;
}

export function entryForm(
  pending: Signal.State<PendingChange | null>,
  { lines, tree, citations, refresh }: FormDeps
): EntryForm {
  const notNamable = computed(() => {
    const change = pending.get();
    if (change === null) return new Set<number>();
    const { cite } = change;
    const rows = citations.get();
    const editing = change.kind === 'edit' ? change.editing.entryId : null;
    const roles = eventRoles(cite.event).length;
    const named = cite.people.filter((p) => p.role !== null || roles === 0);
    // The Citations of the placed record join its Entry.
    const joining = change.kind === 'place' ? change.recordKey : null;
    const listed = Array.isArray(rows) ? rows : [];
    return new Set([
      ...citingHere(listed, change.image, { editing, joining }),
      ...named.map((p) => p.personId)
    ]);
  });

  function change(to: (cite: PendingCite) => Partial<PendingCite>) {
    const now = pending.get();
    if (now !== null) {
      pending.set({ ...now, cite: { ...now.cite, ...to(now.cite) } });
    }
    refresh();
  }

  function setEvent(event: EntryEvent) {
    change(({ people }) => ({
      event,
      people: withEvent(people, event, tree())
    }));
  }

  function setText(text: string) {
    change(() => ({ text }));
  }

  function setField(key: keyof TypedFields, text: string) {
    change(({ fields }) => ({ fields: { ...fields, [key]: text } }));
  }

  function setTick(key: string, on: boolean) {
    change(({ ticks }) => ({ ticks: { ...ticks, [key]: on } }));
  }

  // With no Role, it adds them.
  function setInEntry(person: InEntry) {
    change(({ people }) => ({
      people: [
        ...people.filter(
          (p) =>
            p.personId !== person.personId &&
            (person.role === null || p.role !== person.role)
        ),
        person
      ]
    }));
  }

  // For a new person, it also removes them from the people to make.
  function drop(personId: number) {
    change(({ people, newcomers }) => ({
      people: people.filter((p) => p.personId !== personId),
      newcomers: newcomers.filter((n) => n.personId !== personId)
    }));
  }

  function nameNew(name: PersonName) {
    const now = pending.get();
    const was = now === null ? [] : now.cite.newcomers;
    const personId = Math.min(0, ...was.map((n) => n.personId)) - 1;
    change(({ newcomers }) => ({
      newcomers: [...newcomers, { personId, name }]
    }));
    return personId;
  }

  function setPeople(people: InEntry[]) {
    change(() => ({ people }));
  }

  function unlock(lock: Lock) {
    change(({ unlocked = [] }) => ({ unlocked: [...unlocked, lock] }));
  }

  const anew = computed(() => {
    const now = pending.get();
    return now !== null && isAnew(now);
  });

  function name(personId: number, role: string | null) {
    const now = pending.get();
    if (now === null) return;
    const { event, people } = now.cite;
    if (role === 'CHIL' && event === 'CHR') {
      setPeople(withChild(people, personId, tree()));
    } else setInEntry({ personId, role });
  }

  function choicesFor(role: string | null) {
    const now = pending.get();
    const cite = now === null ? { event: null, people: [] } : now.cite;
    return roleChoice(cite, role, tree(), notNamable.get());
  }

  const shown = computed(() => {
    const now = pending.get();
    return shownLines(lines.offers.get(), now?.cite.ticks ?? {});
  });

  const unread = computed(() => {
    const now = pending.get();
    if (now === null) return new Set<keyof TypedFields>();
    return new Set(unreadFields(now.cite.event, now.cite.fields));
  });

  const locks = computed(() => locksOf(pending.get()));

  const missing = computed(() => {
    const now = pending.get();
    return now === null ? null : missingOf(now.cite);
  });

  return {
    unlock,
    anew,
    notNamable,
    setEvent,
    setText,
    setField,
    setTick,
    offers: lines.offers,
    lines: shown,
    unread,
    locks,
    missing,
    choicesFor,
    name,
    setInEntry,
    nameNew,
    setPeople,
    drop
  };
}
