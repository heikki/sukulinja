// The Entry (ADR-0026, ADR-0033) in the form that the operations carry. It
// gives the location, the Event, the people, the text, the dates and the place.
// It also gives the ticked lines of the changes to the tree. The functions here
// read each part from the body of a request.

import { isEntryEvent, NO_FIELDS } from '@/shared/entries/events';
import type { Offer, Ticked } from '@/shared/entries/offers';
import type {
  Box,
  EntryEvent,
  EntryFields,
  InEntry,
  Newcomer
} from '@/shared/types';

import {
  boxOf,
  fieldsOf,
  isInteger,
  isName,
  listOf,
  optionalString
} from './read';
import type { Fields } from './read';
import { personNameOf } from './tree';

// `fileId` is the file id of the Image.
export interface EntryAt {
  volumeId: string;
  image: number;
  fileId: string;
  box: Box;
}

// An entry made in the app (ADR-0033). `event` is the Event that the person
// chose in the Entry pane. The server refuses null, which means no choice. The
// target also gives the text, the dates, the place, the ticked lines and the
// newcomers.
//
// `replacing` is an Entry with another kind or owner (ADR-0037). The save
// removes it. `seen` comes from the lines. The server refuses the save if the
// tree changed after `seen`.
export interface EntryTarget extends EntryAt {
  event: EntryEvent | null;
  text: string | null;
  fields: EntryFields;
  ticked: Ticked[];
  newcomers?: Newcomer[];
  replacing?: number;
  seen?: number;
}

// The lines of an Entry pane (shared/entries/offers), and the last Change at the
// time of the calculation. A save sends this Change back as `seen` (ADR-0037).
export interface EntryLines {
  offers: Offer[];
  seen: number;
}

// An Entry as it must be after an edit. A part that the edit leaves out stays
// as it is. The server does the ticked lines, whatever else changes. When
// `ticked` is given, it holds all ticked lines. Then the Entry stops to support
// each Fact that has no line in it. When `ticked` is left out, the support
// stays as it is. `seen` works as for a new Entry.
export interface EntryEdit {
  at?: EntryAt;
  event?: EntryEvent;
  text?: string | null;
  people?: InEntry[];
  fields?: EntryFields;
  ticked?: Ticked[];
  newcomers?: Newcomer[];
  seen?: number;
}

// The Entry pane of a placed reference (ADR-0016, ADR-0026). The Conversion
// makes the Entry of the record with this Event, these people and their
// Roles. Then the same save sets the rest of the pane. The server checks all
// of it before the Conversion. A `text` that is left out keeps the text of the
// reference. A page that is left out keeps the page of the reference. The
// support of the converted Citations stays, and the ticked lines add to it.
export interface EntryPlacing {
  event: EntryEvent;
  people: InEntry[];
  text?: string | null;
  fields: EntryFields;
  ticked?: Ticked[];
  newcomers?: Newcomer[];
  seen?: number;
}

// The Entry has the Event, the Volume, the named people and the fields. An
// edited Entry gives its id (`entryId`). Then the server knows the Facts that
// it supports.
export interface EntryAsked {
  volumeId: string;
  entryId?: number;
  event: EntryEvent | null;
  people: InEntry[];
  fields: EntryFields;
  newcomers?: Newcomer[];
}

function entryAtOf(value: unknown): EntryAt | null {
  const fields = fieldsOf(value);
  if (fields === null) return null;
  const { volumeId, image, fileId } = fields;
  if (!isName(volumeId) || !isInteger(image) || !isName(fileId)) return null;
  const box = boxOf(fields.box);
  return box === null ? null : { volumeId, image, fileId, box };
}

// Any other value gives undefined.
function eventOf(value: unknown): EntryEvent | null | undefined {
  if (value === undefined || value === null) return null;
  return isEntryEvent(value) ? value : undefined;
}

// A page number: a whole number above 0, or null. Any other value gives
// undefined.
function pageOf(value: unknown) {
  if (value === undefined || value === null) return null;
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
    ? value
    : undefined;
}

// Each field is a string or null, and the page is a number or null. When the
// value is left out, the result has no fields.
function entryFieldsOf(value: unknown): EntryFields | null {
  if (value === undefined) return NO_FIELDS;
  const fields = fieldsOf(value);
  if (fields === null) return null;
  const date = optionalString(fields.date);
  const lifeDate = optionalString(fields.lifeDate);
  const place = optionalString(fields.place);
  const page = pageOf(fields.page);
  if (date === undefined || lifeDate === undefined || place === undefined) {
    return null;
  }
  return page === undefined ? null : { date, lifeDate, place, page };
}

function tickedOf(value: unknown): Ticked | null {
  const fields = fieldsOf(value);
  if (fields === null || !isName(fields.tag)) return null;
  const { tag, action, factId } = fields;
  if (action !== 'add' && action !== 'support' && action !== 'change') {
    return null;
  }
  if (factId === undefined) return { tag, action };
  return isInteger(factId) ? { tag, action, factId } : null;
}

function newcomerOf(value: unknown): Newcomer | null {
  const fields = fieldsOf(value);
  if (fields === null) return null;
  const { personId } = fields;
  const name = personNameOf(fields.name);
  if (!isInteger(personId) || personId >= 0 || name === null) return null;
  return { personId, name };
}

// A value that is left out gives none.
function newcomersOf(value: unknown) {
  return value === undefined ? [] : listOf(value, newcomerOf);
}

// A value that is left out gives none.
function tickedListOf(value: unknown) {
  return value === undefined ? [] : listOf(value, tickedOf);
}

// The result is null when a part is not valid.
function targetSaysOf(fields: Fields): Omit<EntryTarget, keyof EntryAt> | null {
  const text = optionalString(fields.text);
  const event = eventOf(fields.event);
  const said = entryFieldsOf(fields.fields);
  const ticked = tickedListOf(fields.ticked);
  const newcomers = newcomersOf(fields.newcomers);
  if (text === undefined || event === undefined || said === null) return null;
  const replacing = optionalId(fields.replacing);
  const seen = optionalId(fields.seen);
  if (ticked === null || newcomers === null) return null;
  if (replacing === null || seen === null) return null;
  return {
    event,
    text,
    fields: said,
    ticked,
    newcomers,
    ...(replacing === undefined ? {} : { replacing }),
    ...(seen === undefined ? {} : { seen })
  };
}

// An id, or undefined when it is left out. Any other value gives null.
function optionalId(value: unknown): number | undefined | null {
  if (value === undefined) return undefined;
  return isInteger(value) ? value : null;
}

export function entryTargetOf(value: unknown): EntryTarget | null {
  const at = entryAtOf(value);
  const fields = fieldsOf(value);
  const says = fields === null ? null : targetSaysOf(fields);
  return at === null || says === null ? null : { ...at, ...says };
}

export function inEntryOf(value: unknown): InEntry | null {
  const fields = fieldsOf(value);
  const personId = fields?.personId;
  if (fields === null || !isInteger(personId) || personId === 0) return null;
  const role = optionalString(fields.role);
  return role === undefined ? null : { personId, role };
}

// A part that is left out stays as it is. A part that is there must be valid.
export function entryEditOf(value: unknown): EntryEdit | null {
  const fields = fieldsOf(value);
  if (fields === null) return null;
  const edit: EntryEdit = {};
  if (fields.at !== undefined) {
    const at = entryAtOf(fields.at);
    if (at === null) return null;
    edit.at = at;
  }
  if (fields.event !== undefined) {
    if (!isEntryEvent(fields.event)) return null;
    edit.event = fields.event;
  }
  if (fields.text !== undefined) {
    const text = optionalString(fields.text);
    if (text === undefined) return null;
    edit.text = text;
  }
  if (fields.people !== undefined) {
    const people = listOf(fields.people, inEntryOf);
    if (people === null) return null;
    edit.people = people;
  }
  return said(fields, edit);
}

function said(fields: Fields, edit: EntryEdit): EntryEdit | null {
  const read =
    fields.fields === undefined ? undefined : entryFieldsOf(fields.fields);
  const ticked = tickedListOf(fields.ticked);
  const newcomers = newcomersOf(fields.newcomers);
  const seen = optionalId(fields.seen);
  if (read === null || ticked === null || newcomers === null) return null;
  if (seen === null) return null;
  return {
    ...edit,
    ...(seen === undefined ? {} : { seen }),
    ...(read === undefined ? {} : { fields: read }),
    ...(fields.ticked === undefined ? {} : { ticked }),
    ...(newcomers.length === 0 ? {} : { newcomers })
  };
}

// It must have its Event and people, and no location: the Conversion gives
// the location.
export function entryPlacingOf(value: unknown): EntryPlacing | null {
  const edit = entryEditOf(value);
  if (edit === null || edit.at !== undefined) return null;
  const { event, people, fields, ...rest } = edit;
  if (event === undefined || people === undefined) return null;
  if (fields === undefined) return null;
  return { event, people, fields, ...rest };
}

export function entryAskedOf(value: unknown): EntryAsked | null {
  const fields = fieldsOf(value);
  if (fields === null || !isName(fields.volumeId)) return null;
  const event = eventOf(fields.event);
  const people = listOf(fields.people, inEntryOf);
  const said = entryFieldsOf(fields.fields);
  const newcomers = newcomersOf(fields.newcomers);
  if (event === undefined || people === null || said === null) return null;
  if (newcomers === null) return null;
  const { volumeId, entryId } = fields;
  if (entryId !== undefined && !isInteger(entryId)) return null;
  return {
    volumeId,
    ...(entryId === undefined ? {} : { entryId }),
    event,
    people,
    fields: said,
    newcomers
  };
}
