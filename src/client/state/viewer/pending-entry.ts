import { computed } from '@lit-labs/signals';
import type { Signal } from '@lit-labs/signals';

import { ApiError } from '@/client/dataset-api';
import type { DatasetApi, EntryPlacing, InEntry } from '@/client/dataset-api';
import { eventRoles } from '@/common/entries/events';
import { changesLock, TREE_CHANGED } from '@/common/entries/lock';
import { citingHere } from '@/common/entries/naming';
import type { Offer } from '@/common/entries/offers';
import type {
  Box,
  EntryEvent,
  Newcomer,
  PersonName,
  VolumeCitation
} from '@/common/types';

import type { Selected } from '../selected';
import type { Readable } from '../store';
import type { FamilyIndices } from '../tree';
import { datesRefusal, editedTyped, entryLines, fieldsOf } from './entry-lines';
import type { TypedFields } from './entry-lines';
import { withEvent } from './entry-people';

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
  setInEntry: (person: InEntry) => void;
  // The save makes the person. The result is the number for them (below zero).
  nameNew: (name: PersonName) => number;
  setPeople: (people: InEntry[]) => void;
  drop: (personId: number) => void;
  unlock: (lock: Lock) => void;
  // True when the save makes a new Entry, because its kind or owner changed.
  anew: Readable<boolean>;
}

interface SaveDeps {
  api: DatasetApi;
  selected: Selected;
  fileOf: (n: number) => string | null;
  reload: (volumeId: string) => Promise<void>;
  citations: Readable<VolumeCitation[] | null | 'failed'>;
  tree: () => FamilyIndices;
}

type NewEntry = PendingChange & { kind: 'new' };
type PlacedEntry = PendingChange & { kind: 'place' };

// The people that a person removed are left out.
function namedNew({ people, newcomers }: PendingCite) {
  return newcomers.filter((n) => people.some((p) => p.personId === n.personId));
}
type EditedEntry = PendingChange & { kind: 'edit' };

// True when the save of the edited Entry makes a new Entry, because its kind or
// owner changed (ADR-0037).
function isAnew(change: PendingChange) {
  if (change.kind !== 'edit') return false;
  const { editing, cite } = change;
  return changesLock({ event: editing.event, people: editing.was }, cite);
}

// The edited Entry for the request of its lines. It is none when the save makes
// a new Entry, because then the lines are for a new Entry.
function editedId(change: PendingChange): { entryId?: number } {
  if (change.kind !== 'edit' || isAnew(change)) return {};
  return { entryId: change.editing.entryId };
}

function refuseDates(cite: PendingCite) {
  const wrong = datesRefusal(cite.event, cite.fields);
  if (wrong !== null) throw new ApiError(wrong);
}

// It names no one, or it has no Event when `needsEvent` is true, or it has a
// date that cannot be read.
function refuse(cite: PendingCite, needsEvent: boolean) {
  if (cite.people.length === 0) {
    throw new ApiError('Name someone in the entry.');
  }
  if (needsEvent && cite.event === null) {
    throw new ApiError('Choose what kind of entry it is.');
  }
  refuseDates(cite);
}

// Changes the pending Entry (ADR-0026), new or edited, if there is one: its
// text and its people. It also saves it.
export function pendingEntry(
  pending: Signal.State<PendingChange | null>,
  { api, selected, fileOf, reload, citations, tree }: SaveDeps
) {
  const lines = entryLines(api);

  function refresh() {
    const now = pending.get();
    if (now === null) {
      lines.clear();
      return;
    }
    lines.ask({ volumeId: now.volumeId, ...editedId(now), ...now.cite });
  }

  // Asks for the lines again when the pending change starts, because the tree
  // can have changed since the last request.
  function begin() {
    lines.clear();
    refresh();
  }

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

  // It throws ApiError for a date that cannot be read.
  async function saying(
    volumeId: string,
    cite: PendingCite,
    ids: { entryId?: number } = {}
  ) {
    refuseDates(cite);
    return {
      fields: fieldsOf(cite.event, cite.fields),
      ...(await lines.ticked({ volumeId, ...ids, ...cite }, cite.ticks))
    };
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

  // The Citations of the new Entry show next to the scan after the citations of
  // the Volume reload. They also show in the sources of the Selected person,
  // when that person is in the Entry. The result is the Citation of the
  // Selected person, else of the first named person. It is null when the viewer
  // moved to another view during the save. The function throws ApiError for a
  // refusal.
  async function save(change: NewEntry) {
    const { volumeId, image: at, box, cite } = change;
    const fileId = fileOf(at);
    if (fileId === null) {
      throw new ApiError("The Image isn't listed yet; try again.");
    }
    refuse(cite, false);
    const text = cite.text.trim();
    const made = await api.citeEntry({
      at: {
        volumeId,
        image: at,
        fileId,
        box,
        event: cite.event,
        text: text === '' ? null : text,
        newcomers: namedNew(cite),
        ...(await saying(volumeId, cite))
      },
      people: cite.people
    });
    const id = selected.id.get();
    await reload(volumeId);
    if (pending.get() !== change) return null;
    pending.set(null);
    return made.find((m) => m.personId === id) ?? made[0] ?? null;
  }

  // The Entry pane of a placed reference, for its Conversion (ADR-0016). The
  // server checks it before the Conversion, so a refusal saves nothing. An
  // empty text keeps the Transcription of the record. The result is null when
  // the pane has no Event. The function throws ApiError for a date that cannot
  // be read.
  async function placing(change: PlacedEntry): Promise<EntryPlacing | null> {
    const { volumeId, cite } = change;
    if (cite.event === null) return null;
    const text = cite.text.trim();
    return {
      event: cite.event,
      people: cite.people,
      ...(text === '' ? {} : { text }),
      newcomers: namedNew(cite),
      ...(await saying(volumeId, cite))
    };
  }

  // `from` is the old location of its Box, when it was on another Image.
  function editing(
    entryId: number,
    box: Box,
    rows: VolumeCitation[],
    from?: { image: number; box: Box }
  ) {
    const was = rows.map((r) => ({
      personId: r.personId,
      role: r.citation.role,
      citationId: r.citation.id
    }));
    const text = rows[0]?.citation.text ?? '';
    const event = rows[0]?.citation.event ?? null;
    const fields = editedTyped(event, rows[0]?.citation.fields ?? null, text);
    const people = was.map(({ personId, role }) => ({ personId, role }));
    return {
      cite: { event, people, text, fields, ticks: {}, newcomers: [] },
      editing: { entryId, event, was, text, ...(from ?? { box }) }
    };
  }

  function movedTo(change: EditedEntry) {
    const { volumeId, image, box, editing } = change;
    const sameImage = editing.image === undefined || editing.image === image;
    if (sameImage && JSON.stringify(box) === JSON.stringify(editing.box)) {
      return {};
    }
    const fileId = fileOf(image);
    if (fileId === null) {
      throw new ApiError("The Image isn't listed yet; try again.");
    }
    return { at: { volumeId, image, fileId, box } };
  }

  // All of it changes, or after a refusal, nothing. The result is the old
  // people that are still in it, by their Citation. The function throws
  // ApiError for a refusal.
  async function saveEdit(change: EditedEntry) {
    const { editing } = change;
    const { cite } = change;
    const { event, people, text } = cite;
    refuse(cite, true);
    if (event === null) return [];
    const said = text.trim();
    const rows = isAnew(change)
      ? await saveAnew(change, said === '' ? null : said)
      : await api.editEntry({
          entryId: editing.entryId,
          edit: {
            ...movedTo(change),
            ...(event === editing.event ? {} : { event }),
            text: said === '' ? null : said,
            people,
            newcomers: namedNew(cite),
            ...(await saying(change.volumeId, cite, {
              entryId: editing.entryId
            }))
          }
        });
    await reload(change.volumeId);
    if (pending.get() === change) pending.set(null);
    const now = new Set(rows.map((r) => r.citation.id));
    return editing.was.map((w) => w.citationId).filter((id) => now.has(id));
  }

  // Saves the edited Entry as a new Entry at its current Box, which removes the
  // old Entry (ADR-0037). The result is the Citations of the new Entry.
  async function saveAnew(change: EditedEntry, text: string | null) {
    const { volumeId, image, box, cite, editing } = change;
    const fileId = fileOf(image);
    if (fileId === null) {
      throw new ApiError("The Image isn't listed yet; try again.");
    }
    const replacing = editing.entryId;
    return await api.citeEntry({
      at: {
        volumeId,
        image,
        fileId,
        box,
        event: cite.event,
        text,
        newcomers: namedNew(cite),
        replacing,
        ...(await saying(volumeId, cite))
      },
      people: cite.people
    });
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

  const form: EntryForm = {
    unlock,
    anew,
    notNamable,
    setEvent,
    setText,
    setField,
    setTick,
    offers: lines.offers,
    setInEntry,
    nameNew,
    setPeople,
    drop
  };
  // When the server refuses because the tree changed after the list of the
  // lines, the state lists them again for the next save (ADR-0037).
  function relisting<A extends unknown[], T>(
    saving: (...args: A) => Promise<T>
  ) {
    return async (...args: A) => {
      try {
        return await saving(...args);
      } catch (err) {
        if (err instanceof ApiError && err.message === TREE_CHANGED) begin();
        throw err;
      }
    };
  }

  return {
    form,
    save: relisting(save),
    editing,
    saveEdit: relisting(saveEdit),
    placing,
    relisting,
    begin,
    refresh,
    refuse
  };
}
