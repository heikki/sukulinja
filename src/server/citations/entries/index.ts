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

import type { EntryEvent, EntryFields } from '@/common/entry-events';
import { changesLock, LOCKED, TREE_CHANGED } from '@/common/entry-lock';
import {
  ALREADY_LINKED,
  citingImage,
  namingRefusal
} from '@/common/entry-naming';
import type { Ticked } from '@/common/entry-offers';
import type {
  EntryAsked,
  EntryAt,
  EntryEdit,
  EntryLines,
  EntryTarget,
  InEntry,
  Newcomer
} from '@/common/operations';
import type { VolumeCitation } from '@/common/types';

import { lastChange } from '../../changes/changes';
import type { NewChange } from '../../changes/changes';
import type { openAppCitations } from '../app-citations';
import { viewerUrl } from '../astia/astia';
import type { Images } from '../images';
import type { createSupport } from '../support';
import { plainText } from '../text';
import { fieldsRefusal, keptFields } from './fields';
import { NewcomerRefused, newcomersRefusal } from './newcomers';
import type { entryNewcomers } from './newcomers';
import { openEntries } from './storage';
import type { EntryCitation, StoredEntry } from './storage';
import type { entryTree, Offered } from './tree';

export { CITATIONS_READ, dropUncitedEntries } from './storage';
export { gatherEntries, putBookPages, putEntryFields } from './gathering';
export { entryTree } from './tree';
export { entryNewcomers } from './newcomers';

export type { EntryAt, EntryEdit, InEntry } from '@/common/operations';

interface Refused {
  rejected: string;
}

// The parts of the Citations of the dataset that the Entries read and write.
interface EntryDeps<R> {
  made: ReturnType<typeof openAppCitations>;
  images: Images;
  // The archives with Images that can be cited.
  citableArchives: () => Promise<string[]>;
  // The Citations that link into the Volume, as the Scan viewer lists them.
  inVolume: (volumeId: string) => Promise<VolumeCitation[]>;
  volumeArchive: (volumeId: string) => Promise<string | null>;
  personExists: (personId: number) => boolean;
  support: ReturnType<typeof createSupport>;
  // Compares the Entry with the tree: the changes to the Facts of its owner.
  tree: ReturnType<typeof entryTree>;
  // Makes the people that the Entry names and that are not in the tree yet.
  newcomers: ReturnType<typeof entryNewcomers>;
  changed: (change: NewChange) => void;
  // A Citation as the Scan viewer lists it.
  listed: (citationId: number) => Promise<VolumeCitation>;
  // Removes a Citation with its support and notes, and writes its Change. The
  // result is the removed Citation, or null when there is none.
  uncite: (citationId: number) => R | null;
}

function sameAt(a: EntryAt, b: StoredEntry) {
  return (
    a.volumeId === b.volumeId &&
    a.image === b.image &&
    a.fileId === b.fileId &&
    a.box.left === b.box.left &&
    a.box.top === b.box.top &&
    a.box.width === b.box.width &&
    a.box.height === b.box.height
  );
}

// True when the edit changes the people of the Entry or their Roles. This is a
// change of the people, the Event, or the Image of the Box. Only then does the
// save check the names again. Thus an older Entry can keep its text as it is.
function renames(edit: EntryEdit, moved: boolean) {
  return edit.people !== undefined || edit.event !== undefined || moved;
}

// True when a named person is neither a person in the tree nor a newcomer.
function unknown(people: InEntry[], personExists: (id: number) => boolean) {
  return people.some((p) => p.personId > 0 && !personExists(p.personId));
}

// Runs the save in its transaction. The result is the save, or the reason for a
// refused part.
function saved<T>(db: Database, save: () => T): T | Refused {
  try {
    return db.transaction(save)();
  } catch (err) {
    if (err instanceof NewcomerRefused) return { rejected: err.message };
    throw err;
  }
}

export function createEntries<R>(db: Database, deps: EntryDeps<R>) {
  const {
    made,
    images,
    citableArchives,
    inVolume,
    volumeArchive,
    personExists
  } = deps;
  const { tree, newcomers, changed, listed, uncite } = deps;
  const stored = openEntries(db);

  // The reason why an Entry of the Event on the Image cannot name the people
  // (common/entry-naming). Another reason is a Citation that links the Image
  // and is not a Citation of the Entry. `was` gives the earlier people. The
  // result is null when the Entry can name the people.
  async function refusal(
    at: { volumeId: string; image: number },
    event: EntryEvent | null,
    people: InEntry[],
    entry: { id: number; was: EntryCitation[] } | null
  ) {
    const before = entry?.was.map((c) => c.personId) ?? [];
    const refused = namingRefusal(event, people, before);
    if (refused !== null) return refused;
    const linking = citingImage(
      await inVolume(at.volumeId),
      at.image,
      entry?.id ?? null
    );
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

  // The changes that the Entry would make to the tree. The result is a refusal
  // when a ticked line is not among them.
  async function offeredFor(
    shape: Parameters<typeof tree.offered>[0],
    ticked: Ticked[]
  ): Promise<Offered | Refused> {
    const offered = await tree.offered(shape);
    const refused = tree.tickRefusal(offered, ticked);
    return refused === null ? offered : { rejected: refused };
  }

  // The fields that the Entry keeps, the changes to the tree with them, and the
  // ticked lines. The result is a refusal when the app cannot read a date, or
  // when a ticked line is not offered.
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

  // The offered and the ticked lines of an Entry pane.
  interface Lines {
    offered: Offered;
    ticked: Ticked[];
    untick?: boolean;
  }

  // Does the ticked lines for the saved Entry, through the Citation of its
  // owner. With `untick`, the Entry stops to support each Fact that has no
  // ticked line. An edit that sends its lines sets `untick`. An edit that sends
  // no lines keeps the support as it is.
  function doTicked(
    entryId: number,
    saved: { event: EntryEvent | null; people: InEntry[] },
    { offered, ticked, untick = false }: Lines
  ) {
    const citations = stored.citationsOf(entryId);
    tree.doTicked(saved, offered, ticked, {
      citationOf: (personId) =>
        citations.find((c) => c.personId === personId)!.id,
      citations: untick ? citations.map((c) => c.id) : []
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
      stored.citationsOf(entryId).map(async (c) => await listed(c.id))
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

  // Compares the people of the Entry with the people that it must name, person
  // by person.
  function diffed(was: EntryCitation[], people: InEntry[]) {
    return {
      added: people.filter((p) => !was.some((w) => w.personId === p.personId)),
      gone: was.filter((w) => !people.some((p) => p.personId === w.personId)),
      retyped: was.flatMap((w) => {
        const now = people.find((p) => p.personId === w.personId);
        return now === undefined || now.role === w.role ? [] : [{ w, now }];
      })
    };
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

  // The Entry that a new Entry replaces, with its Citations. The names check of
  // the new Entry ignores the links of these people to the Image. `entry` is
  // null when the new Entry replaces none. The result is null when there is no
  // such Entry. It is a refusal when the Entry is in another Volume.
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
    if (people.length === 0) return { rejected: 'Name someone in it.' };
    const replacing = replacedBy(at);
    if (replacing === null || 'rejected' in replacing) return replacing;
    const fresh = newcomersRefusal(at.event, people, at.newcomers ?? []);
    if (fresh !== null) return { rejected: fresh };
    const checked = await images.imageToCite(at, await citableArchives());
    if ('rejected' in checked) return checked;
    const replaced = replacing.entry;
    const refused = await refusal(at, at.event, people, replaced);
    return refused === null ? { checked, replaced } : { rejected: refused };
  }

  // Moves the Entry and sets its text, with a Change on each of its Citations
  // in `kept`.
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
    at: { volume: string; image: number },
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

  // Changes the Role of the person on the Citation. The Citation stays.
  function recast(
    c: EntryCitation,
    role: string | null,
    at: { volume: string; image: number }
  ) {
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

  // The people, the Event and the new location of the Entry after the edit. The
  // function checks the people when they, the Event or the Box change. The
  // result is null when a named person is not a person.
  async function renamed(
    entryId: number,
    entry: StoredEntry,
    was: EntryCitation[],
    edit: EntryEdit
  ) {
    const people = edit.people ?? was;
    if (unknown(people, personExists)) return null;
    const event = edit.event ?? entry.event;
    const to = await movedTo(entry, edit.at);
    if (to !== null && 'rejected' in to) return to;
    if (renames(edit, to !== null)) {
      const at = to ?? entry;
      const refused = await refusal(at, event, people, { id: entryId, was });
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
    entryId: number,
    entry: StoredEntry,
    was: EntryCitation[],
    edit: EntryEdit
  ) {
    const named = await renamed(entryId, entry, was, edit);
    if (named === null || 'rejected' in named) return named;
    const { people, to, event } = named;
    const fresh = newcomersRefusal(event, people, edit.newcomers ?? []);
    if (fresh !== null) return { rejected: fresh };
    const said = await saying(
      { volumeId: (to ?? entry).volumeId, entryId, event, people },
      edit.fields ?? entry.fields,
      edit.ticked ?? []
    );
    if ('rejected' in said) return said;
    return { people, to, event, ...said };
  }

  // Sets a new Event on the Entry, if it is different. It writes a Change on
  // each of its Citations in `kept`.
  function rekind(
    entryId: number,
    { from, to }: { from: EntryEvent | null; to: EntryEvent | null },
    at: { volume: string; image: number },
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
  function write(
    entryId: number,
    e: Omit<StoredEntry, 'event'> & {
      was: EntryCitation[];
      people: InEntry[];
      to: (EntryAt & { volume: string }) | null;
      text: string | null | undefined;
      event: EntryEvent | null;
      wasEvent: EntryEvent | null;
      fields: EntryFields;
    }
  ) {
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

    // Changes the Entry as `edit` gives, all of the edit or none of it. The
    // edit moves the Box, sets and tidies the text, and compares the people one
    // by one. New people get a Citation. Removed people lose theirs. People
    // with a changed Role keep theirs. The function first checks the Entry as
    // it would be after the edit. It checks the people when they or the Box
    // change. The result gives the Citations as the Scan viewer lists them. It
    // is null when the Entry does not exist, or when a named person is not a
    // person. It is a rejection in the same cases as `make`.
    async edit(
      entryId: number,
      edit: EntryEdit
    ): Promise<VolumeCitation[] | Refused | null> {
      const entry = stored.entryOf(entryId);
      if (entry === null) return null;
      const was = stored.citationsOf(entryId);
      const ok = await checked(entryId, entry, was, edit);
      if (ok === null || 'rejected' in ok) return ok;
      const text = edit.text === undefined ? undefined : plainText(edit.text);
      if (changedSince(edit.seen)) return { rejected: TREE_CHANGED };
      const done = saved(db, () => {
        const now = madeNow(ok.event, ok.people, edit.newcomers, true);
        const e = { ...entry, was, ...ok, people: now };
        write(entryId, { ...e, text, wasEvent: entry.event });
        const saved = { event: ok.event, people: now };
        doTicked(entryId, saved, {
          offered: ok.offered,
          ticked: ok.ticked,
          untick: edit.ticked !== undefined
        });
        return null;
      });
      if (done !== null) return done;
      return await listedOf(entryId);
    },

    // Removes the Citation of a person for an Entry, with its Change. When the
    // last Citation goes, the Entry also goes. The result is the removed
    // Citation, or null when it is not a Citation of an Entry.
    unname(citationId: number) {
      if (stored.ofCitation(citationId) === null) return null;
      return db.transaction(() => uncite(citationId))();
    },

    // Removes the Entry with all its Citations, each with its Change. The
    // result is the number of removed Citations, or null when the Entry does
    // not exist.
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
