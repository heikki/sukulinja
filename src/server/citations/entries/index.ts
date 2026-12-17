// The Entry (ADR-0026): one record in a church book, on one Image, with its
// Box, its Event and its Transcription. The dataset holds it one time for all
// the people with a Citation of it, each in their Role. Only the Citations of
// an Image that the app made cite an Entry. A Church-book reference keeps its
// link on its citation until `citations/myheritage/` goes.
//
// This module makes, edits and removes Entries, and unnames people. Each step
// is one transaction with its Changes. The modules beside it hold the storage,
// the Roles from the tree, and the gathering.

import type { Database } from 'bun:sqlite';

import type { Images } from '@/server/books';
import { lastChange } from '@/server/changes/changes';
import type { NewChange } from '@/server/changes/changes';
import type { createSupport } from '@/server/citations/support';
import { plainText } from '@/server/common/text';
import { NO_FIELDS } from '@/shared/entries/events';
import { changesLock, LOCKED, TREE_CHANGED } from '@/shared/entries/lock';
import {
  ALREADY_LINKED,
  citingHere,
  namingRefusal,
  NO_ONE
} from '@/shared/entries/naming';
import type { Ticked } from '@/shared/entries/offers';
import type {
  ConversionTarget,
  EntryAsked,
  EntryAt,
  EntryEdit,
  EntryLines,
  EntryPlacing,
  EntryTarget
} from '@/shared/operations';
import type {
  Box,
  EntryEvent,
  EntryFields,
  InEntry,
  Newcomer,
  VolumeCitation
} from '@/shared/types';

import { placedEdit, renames, sameAt } from './edit-diff';
import { entryWriter } from './edit-write';
import { fieldsRefusal, keptFields } from './fields';
import { NewcomerRefused, newcomersRefusal } from './newcomers';
import type { entryNewcomers } from './newcomers';
import { openEntries } from './storage';
import type { EntryCitation, StoredEntry } from './storage';
import type { entryTree, Offered } from './tree';
export type { InEntry } from '@/shared/types';

export interface NewEntryAt {
  volumeId: string;
  // The label of the Volume and the title of its archive. They give the title
  // of its source.
  volume: string;
  archive?: string | null;
  image: number;
  fileId: string;
  box: Box;
  event: EntryEvent | null;
  text: string | null;
  // When true, the app stores a new row even when an equal Entry exists. An
  // Entry that replaces another uses this (ADR-0037).
  fresh?: boolean;
}

// The part of the Citations made in the app that stores an Entry and cites it.
export interface EntryMaker {
  entry: (e: NewEntryAt) => number;
  cite: (entryId: number, personId: number, role: string | null) => number;
}

export { CITATIONS_READ } from './storage';
export {
  entryJoinedAt,
  gatherEntries,
  putBookPages,
  putEntryFields
} from './gathering';
export { entryTree } from './tree';
export { entryNewcomers } from './newcomers';

export type { EntryAt, EntryEdit } from '@/shared/operations';

interface Refused {
  rejected: string;
}

const NOT_A_PERSON = 'Someone in it is not in the tree.';

// The reads of the Citations that the Entries need (citation-reads.ts).
interface EntryReads {
  citableArchives: () => Promise<string[]>;
  inVolume: (volumeId: string) => Promise<VolumeCitation[]>;
  volumeArchive: (volumeId: string) => Promise<string | null>;
  personExists: (personId: number) => boolean;
  listed: (citationId: number) => Promise<VolumeCitation>;
}

interface EntryDeps<R> {
  made: EntryMaker;
  images: Images;
  reads: EntryReads;
  support: ReturnType<typeof createSupport>;
  tree: ReturnType<typeof entryTree>;
  newcomers: ReturnType<typeof entryNewcomers>;
  changed: (change: NewChange) => void;
  // The result is the removed Citation, or null when there is none.
  uncite: (citationId: number) => R | null;
}

interface Earlier {
  before?: number[];
  editing?: number | null;
  joining?: string | null;
}

// The people that cite a record, and its key (ADR-0016). A Conversion makes
// their citations the Citations of one Entry. This is the Entry `entryId`
// (`entryJoinedAt`), or a new Entry when `entryId` is null.
export interface Joining {
  recordKey: string;
  people: number[];
  entryId: number | null;
}

// How a save checks the Entry. `editing` is the saved Entry, if there is one.
// The links of its Citations to the Image do not count. The links of the
// references of the record `joining` also do not count. With `fresh`, the
// lines are the lines of a new Entry. The Entry pane of a placed reference
// lists them so.
interface Checking {
  editing: number | null;
  joining?: string | null;
  fresh?: boolean;
}

// The saved Entry whose lines a save asks for. A new Entry has none.
function linesFor({ editing, fresh = false }: Checking) {
  return fresh || editing === null ? {} : { entryId: editing };
}

function unknown(people: InEntry[], personExists: (id: number) => boolean) {
  return people.some((p) => p.personId > 0 && !personExists(p.personId));
}

// The result is the save, or the reason for a refused part.
function saved<T>(db: Database, save: () => T): T | Refused {
  try {
    return db.transaction(save)();
  } catch (err) {
    if (err instanceof NewcomerRefused) return { rejected: err.message };
    throw err;
  }
}

export function createEntries<R>(db: Database, deps: EntryDeps<R>) {
  const { made, images, tree, newcomers, changed, uncite } = deps;
  const { citableArchives, inVolume, volumeArchive, personExists, listed } =
    deps.reads;
  const stored = openEntries(db);

  // The reason why an Entry of the Event on the Image cannot name the people
  // (shared/entries/naming). Another reason is a Citation that links the Image
  // and is not a Citation of the Entry. `earlier` gives the earlier people, the
  // Entry, and the record that joins the Entry. The result is null when the
  // Entry can name the people.
  async function refusal(
    at: { volumeId: string; image: number },
    event: EntryEvent | null,
    people: InEntry[],
    earlier: Earlier = {}
  ) {
    const { before = [], editing = null, joining = null } = earlier;
    const refused = namingRefusal(event, people, before);
    if (refused !== null) return refused;
    const rows = await inVolume(at.volumeId);
    const linking = citingHere(rows, at.image, { editing, joining });
    return people.some((p) => linking.has(p.personId)) ? ALREADY_LINKED : null;
  }

  // Stores the Citation of the person for the Entry, with its Change, and gives
  // its id. The Citation supports nothing by itself. Only the ticked lines in
  // the Entry pane add support (ADR-0033).
  function name(
    entryId: number,
    p: InEntry,
    at: { volume: string; image: number }
  ) {
    const id = made.cite(entryId, p.personId, p.role);
    changed({
      on: { citationId: id },
      what: { kind: 'cite', volume: at.volume, image: at.image }
    });
    return id;
  }

  const write = entryWriter({ stored, changed, name, uncite });

  // The result is a refusal when a ticked line is not among them.
  async function offeredFor(
    shape: Parameters<typeof tree.offered>[0],
    ticked: Ticked[]
  ): Promise<Offered | Refused> {
    const offered = await tree.offered(shape);
    const refused = tree.tickRefusal(offered, ticked);
    return refused === null ? offered : { rejected: refused };
  }

  // The result is a refusal when the app cannot read a date, or when a ticked
  // line is not offered.
  async function saying(
    shape: Omit<Parameters<typeof tree.offered>[0], 'fields'>,
    given: EntryFields,
    ticked: Ticked[]
  ) {
    const fields = keptFields(shape.event, given);
    const wrong = fieldsRefusal(fields);
    if (wrong !== null) return { rejected: wrong };
    const offered = await offeredFor({ ...shape, fields }, ticked);
    return 'rejected' in offered ? offered : { fields, offered, ticked };
  }

  interface Lines {
    offered: Offered;
    ticked: Ticked[];
    untick?: boolean;
  }

  // With `untick`, the Entry stops to support each Fact that has no ticked
  // line. An edit that sends its lines sets `untick`. An edit that sends no
  // lines keeps the support as it is.
  function doTicked(
    entryId: number,
    saved: { event: EntryEvent | null; people: InEntry[] },
    { offered, ticked, untick = false }: Lines
  ) {
    const named = stored.peopleOf(entryId);
    const citations = untick ? stored.citationsOf(entryId) : [];
    tree.doTicked(saved, offered, ticked, {
      citationOf: (personId) => named.find((c) => c.personId === personId)!.id,
      citations: citations.map((c) => c.id)
    });
  }

  // Makes the newcomers and gives the people with their ids. It also makes the
  // couple of a marriage a family, except in an edit (`editing`, ADR-0037).
  function madeNow(
    event: EntryEvent | null,
    people: InEntry[],
    those: Newcomer[] | undefined,
    editing = false
  ) {
    return newcomers.make(event, people, those ?? [], editing);
  }

  async function listedOf(entryId: number) {
    return await Promise.all(
      stored.peopleOf(entryId).map(async (c) => await listed(c.id))
    );
  }

  // The location of the Entry after the move. The Box must be citable there.
  // The result is null when the Entry does not move.
  async function movedTo(
    entry: StoredEntry,
    at: EntryAt | undefined
  ): Promise<(EntryAt & { volume: string }) | Refused | null> {
    if (at === undefined || sameAt(at, entry)) return null;
    if (at.volumeId !== entry.volumeId) {
      return { rejected: 'An entry stays in its Volume.' };
    }
    const checked = await images.imageToCite(at, await citableArchives());
    if ('rejected' in checked) return checked;
    return { ...at, ...checked };
  }

  async function offersOf(asked: EntryAsked) {
    const fields = keptFields(asked.event, asked.fields);
    return (await tree.offered({ ...asked, fields })).offers;
  }

  // True when the tree changed after the Entry pane listed its lines
  // (ADR-0037). `seen` is the last Change at that time. A save without `seen`
  // skips this check.
  function changedSince(seen: number | undefined) {
    return seen !== undefined && lastChange(db) > seen;
  }

  // The names check of the new Entry ignores the links of these people to the
  // Image. `entry` is null when the new Entry replaces none. The result is null
  // when there is no such Entry. It is a refusal when the Entry is in another
  // Volume.
  function replacedBy(at: {
    volumeId: string;
    replacing?: number;
  }): { entry: { id: number; was: EntryCitation[] } | null } | Refused | null {
    if (at.replacing === undefined) return { entry: null };
    const entry = stored.entryOf(at.replacing);
    if (entry === null) return null;
    if (entry.volumeId !== at.volumeId) {
      return { rejected: 'An entry stays in its Volume.' };
    }
    const was = stored.citationsOf(at.replacing);
    return { entry: { id: at.replacing, was } };
  }

  // Moves the notes and media of each person from the old Citation to the new
  // Citation `ids[i]`. Then it removes the old Citations. The people that the
  // new Entry does not name lose their Citations, as in an edit that removes
  // them. The new people get their Citations first. Thus the Source of the
  // Volume is still cited and keeps its notes.
  function replace(was: EntryCitation[], people: InEntry[], ids: number[]) {
    for (const c of was) {
      const i = people.findIndex((p) => p.personId === c.personId);
      if (i !== -1) stored.passOn(c.id, ids[i]!);
      uncite(c.id);
    }
  }

  // Checks a new Entry. The result is null when a named person is not a person.
  // It is a refusal when the Entry cannot be cited there, when it cannot name
  // the people, or when the replaced Entry is not valid. Otherwise the result
  // gives the cited location and the replaced Entry, if any.
  async function makeChecked(at: Omit<EntryTarget, 'text'>, people: InEntry[]) {
    if (unknown(people, personExists)) return null;
    if (people.length === 0) return { rejected: NO_ONE };
    const replacing = replacedBy(at);
    if (replacing === null || 'rejected' in replacing) return replacing;
    const fresh = newcomersRefusal(at.event, people, at.newcomers ?? []);
    if (fresh !== null) return { rejected: fresh };
    const checked = await images.imageToCite(at, await citableArchives());
    if ('rejected' in checked) return checked;
    const replaced = replacing.entry;
    const refused = await refusal(
      at,
      at.event,
      people,
      replaced === null
        ? {}
        : { before: replaced.was.map((c) => c.personId), editing: replaced.id }
    );
    return refused === null ? { checked, replaced } : { rejected: refused };
  }

  // The function checks the people when they, the Event or the Box change. The
  // result is null when a named person is not a person.
  async function renamed(
    entry: StoredEntry & { was: EntryCitation[] },
    edit: EntryEdit,
    { editing, joining }: Checking
  ) {
    const { was } = entry;
    const people = edit.people ?? was;
    if (unknown(people, personExists)) return null;
    const event = edit.event ?? entry.event;
    const to = await movedTo(entry, edit.at);
    if (to !== null && 'rejected' in to) return to;
    if (renames(edit, to !== null)) {
      const at = to ?? entry;
      const before = was.map((c) => c.personId);
      const refused = await refusal(at, event, people, {
        before,
        editing,
        joining
      });
      if (refused !== null) return { rejected: refused };
    }
    // The kind and the owner stay as saved (ADR-0037). A change needs a new
    // Entry.
    if (changesLock({ event: entry.event, people: was }, { event, people })) {
      return { rejected: LOCKED };
    }
    return { people, to, event };
  }

  // Checks the edit as a whole, as the Entry would be after it: the people, the
  // fields and the ticked lines. The result is null when a named person is not
  // a person.
  async function checked(
    entry: StoredEntry & { was: EntryCitation[] },
    edit: EntryEdit,
    checking: Checking
  ) {
    const named = await renamed(entry, edit, checking);
    if (named === null || 'rejected' in named) return named;
    const { people, to, event } = named;
    const refused = newcomersRefusal(event, people, edit.newcomers ?? []);
    if (refused !== null) return { rejected: refused };
    const said = await saying(
      {
        volumeId: (to ?? entry).volumeId,
        ...linesFor(checking),
        event,
        people
      },
      edit.fields ?? entry.fields,
      edit.ticked ?? []
    );
    if ('rejected' in said) return said;
    return { people, to, event, ...said };
  }

  // The Entry as a Conversion with an Entry pane will leave it: the Entry that
  // the record joins, or a new Entry of the Event of the pane at the Box. The
  // people of the record are in it, with the Roles that the pane gives them
  // (app-citations). The new Entry needs no label or file of the Volume,
  // because the pane does not move it.
  function afterConversion(
    at: ConversionTarget,
    placing: EntryPlacing,
    joining: Joining
  ): StoredEntry & { was: EntryCitation[] } {
    const record = joining.people.map((personId) => ({
      id: 0,
      personId,
      role: placing.people.find((p) => p.personId === personId)?.role ?? null,
      text: null
    }));
    const { entryId } = joining;
    const joined = entryId === null ? null : stored.entryOf(entryId);
    if (entryId === null || joined === null) {
      const { event } = placing;
      const fresh = { volume: '', fileId: '', event, fields: NO_FIELDS };
      return { ...at, ...fresh, was: record };
    }
    return { ...joined, was: [...stored.peopleOf(entryId), ...record] };
  }

  // With `untick`, the Entry stops to support each Fact that has no ticked
  // line. With `fresh`, the edit is the first save of a new Entry. Then its
  // lines are the lines of a new Entry, and it can make a family (ADR-0037).
  async function editNow(
    entryId: number,
    edit: EntryEdit,
    { untick, fresh = false }: { untick: boolean; fresh?: boolean }
  ): Promise<VolumeCitation[] | Refused | null> {
    const entry = stored.entryOf(entryId);
    if (entry === null) return null;
    const was = stored.peopleOf(entryId);
    const ok = await checked({ ...entry, was }, edit, {
      editing: entryId,
      fresh
    });
    if (ok === null || 'rejected' in ok) return ok;
    const text = edit.text === undefined ? undefined : plainText(edit.text);
    if (changedSince(edit.seen)) return { rejected: TREE_CHANGED };
    const done = saved(db, () => {
      const now = madeNow(ok.event, ok.people, edit.newcomers, !fresh);
      const e = { ...entry, was, ...ok, people: now };
      write(entryId, { ...e, text, wasEvent: entry.event });
      const saved = { event: ok.event, people: now };
      doTicked(entryId, saved, {
        offered: ok.offered,
        ticked: ok.ticked,
        untick
      });
      return null;
    });
    if (done !== null) return done;
    return await listedOf(entryId);
  }

  return {
    // Makes an Entry of the Event at the Box, with a Citation for each named
    // person in their Role. The result gives the Citations as the Scan viewer
    // lists them. With `replacing` (ADR-0037), the same transaction removes the
    // old Entry with its Citations and their support. The old Entry must be in
    // the same Volume. The result is null when a named person is not a person,
    // or when the replaced Entry does not exist. It is a rejection when the
    // entry cannot be cited there, or when it cannot name the people.
    async make(
      at: Omit<EntryTarget, 'text'>,
      text: string | null,
      people: InEntry[]
    ): Promise<VolumeCitation[] | Refused | null> {
      const ok = await makeChecked(at, people);
      if (ok === null || 'rejected' in ok) return ok;
      const { checked, replaced } = ok;
      const { event, volumeId } = at;
      const said = await saying(
        { volumeId, event, people },
        at.fields,
        at.ticked
      );
      if ('rejected' in said) return said;
      const { fields, offered, ticked } = said;
      const archive = await volumeArchive(at.volumeId);
      if (changedSince(at.seen)) return { rejected: TREE_CHANGED };
      const ids = saved(db, () => {
        const now = madeNow(event, people, at.newcomers);
        const entryId = made.entry({
          ...at,
          ...checked,
          archive,
          text: plainText(text),
          fresh: replaced !== null
        });
        stored.setFields(entryId, fields);
        const entry = stored.entryOf(entryId)!;
        const named = now.map((p) => name(entryId, p, entry));
        replace(replaced?.was ?? [], now, named);
        doTicked(entryId, { event, people: now }, { offered, ticked });
        return named;
      });
      if ('rejected' in ids) return ids;
      return await Promise.all(ids.map(listed));
    },

    // The changes that an Entry would make to the tree now: the lines of its
    // Entry pane (ADR-0033).
    offers: offersOf,

    // The lines of the Entry, with the last Change before the calculation. A
    // save sends this Change back (ADR-0037).
    async lines(asked: EntryAsked): Promise<EntryLines> {
      const seen = lastChange(db);
      return { offers: await offersOf(asked), seen };
    },

    // The edit moves the Box, sets and tidies the text, and compares the people
    // one by one. New people get a Citation. Removed people lose theirs. People
    // with a changed Role keep theirs. The function first checks the Entry as
    // it would be after the edit. It checks the people when they or the Box
    // change. The result gives the Citations as the Scan viewer lists them. It
    // is null when the Entry does not exist, or when a named person is not a
    // person. It is a rejection in the same cases as `make`.
    async edit(
      entryId: number,
      edit: EntryEdit
    ): Promise<VolumeCitation[] | Refused | null> {
      return await editNow(entryId, edit, {
        untick: edit.ticked !== undefined
      });
    },

    // Checks the Entry pane of a placed reference before its Conversion
    // (ADR-0016). The check is the check of `place`, on the Entry as the
    // Conversion will leave it (`afterConversion`). The result is null when the
    // Conversion can make the Entry of the pane.
    async placeRefusal(
      at: ConversionTarget,
      placing: EntryPlacing,
      joining: Joining
    ): Promise<Refused | null> {
      const entry = afterConversion(at, placing, joining);
      const ok = await checked(entry, placedEdit(placing, entry, joining), {
        editing: joining.entryId,
        joining: joining.recordKey,
        fresh: joining.entryId === null
      });
      if (ok === null) return { rejected: NOT_A_PERSON };
      if ('rejected' in ok) return ok;
      return changedSince(placing.seen) ? { rejected: TREE_CHANGED } : null;
    },

    // Sets the Entry that a Conversion made to the data of the Entry pane
    // (ADR-0016, placedEdit). `joining` holds the people of the converted
    // record. The support of the converted Citations stays, and the ticked
    // lines add to it. A new Entry has its first save here. `fresh` is true
    // when the Conversion made the Entry. The gathering of the Conversion tells
    // this, so a save of another request cannot change it.
    async place(
      entryId: number,
      placing: EntryPlacing,
      joining: Joining,
      { fresh }: { fresh: boolean }
    ) {
      const entry = stored.entryOf(entryId);
      if (entry === null) return null;
      const was = stored.peopleOf(entryId);
      const edit = placedEdit(placing, { ...entry, was }, joining);
      return await editNow(entryId, edit, { untick: false, fresh });
    },

    // When the last Citation goes, the Entry also goes. The result is the
    // removed Citation, or null when it is not a Citation of an Entry.
    unname(citationId: number) {
      if (stored.ofCitation(citationId) === null) return null;
      return db.transaction(() => uncite(citationId))();
    },

    // The result is the number of removed Citations, or null when the Entry
    // does not exist.
    remove(entryId: number) {
      const ids = stored.citationsOf(entryId).map((c) => c.id);
      if (ids.length === 0) return null;
      db.transaction(() => {
        for (const id of ids) uncite(id);
      })();
      return ids.length;
    }
  };
}
