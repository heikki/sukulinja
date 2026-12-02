// The Event that an Entry records (ADR-0033): a baptism, a marriage, a burial
// or a household line. A person chooses it in the Entry pane. The Event gives
// the Roles of the people in the Entry. A Volume can hold several Registers,
// and its label does not tell this. Thus the first guess comes from the
// previous Entry in the Volume, and only after that from the Book.

import { bookKind } from './books';
import type { BookKind, Box, VolumeCitation } from './types';

// The GEDCOM citation EVEN of an Entry.
export type EntryEvent = 'CHR' | 'MARR' | 'BURI' | 'RESI';

export interface EntryRole {
  role: string;
  label: string;
}

// The values of an Entry, as its book writes them (ADR-0033). `date` is the
// date of the Event. `lifeDate` is the date of the birth or the death before
// it, for example Born for a baptism or Died for a burial. Both are GEDCOM
// dates. `place` is the place as the book writes it ("Pyhäjärvi 2"). `page` is
// the page number that the book writes there (ADR-0039). Null means that the
// Entry does not give the value.
export interface EntryFields {
  date: string | null;
  lifeDate: string | null;
  place: string | null;
  page: number | null;
}

export const NO_FIELDS: EntryFields = {
  date: null,
  lifeDate: null,
  place: null,
  page: null
};

// A date of an Entry in its Entry pane, and the Fact that it gives. For
// example, "Born" gives a Birth.
export interface EntryDate {
  key: 'date' | 'lifeDate';
  tag: string;
  label: string;
}

// Each Event with its name in the Entry pane, its Roles and its dates. A Role
// is a GEDCOM citation ROLE. The dates are in the order of the book. The date
// of a household line is the years of its Volume.
//
// A burial or a household line names one person, with no Role. The
// Transcription tells the place of the person in the household, for example
// isäntä or piika.
export const ENTRY_EVENTS: ReadonlyArray<{
  event: EntryEvent;
  label: string;
  roles: readonly EntryRole[];
  dates: readonly EntryDate[];
}> = [
  {
    event: 'CHR',
    label: 'Baptism',
    roles: [
      { role: 'CHIL', label: 'Child' },
      { role: 'FATH', label: 'Father' },
      { role: 'MOTH', label: 'Mother' }
    ],
    dates: [
      { key: 'lifeDate', tag: 'BIRT', label: 'Born' },
      { key: 'date', tag: 'CHR', label: 'Baptised' }
    ]
  },
  {
    event: 'MARR',
    label: 'Marriage',
    roles: [
      { role: 'HUSB', label: 'Groom' },
      { role: 'WIFE', label: 'Bride' }
    ],
    dates: [{ key: 'date', tag: 'MARR', label: 'Married' }]
  },
  {
    event: 'BURI',
    label: 'Burial',
    roles: [],
    dates: [
      { key: 'lifeDate', tag: 'DEAT', label: 'Died' },
      { key: 'date', tag: 'BURI', label: 'Buried' }
    ]
  },
  { event: 'RESI', label: 'Household line', roles: [], dates: [] }
];

export function isEntryEvent(value: unknown): value is EntryEvent {
  return ENTRY_EVENTS.some((e) => e.event === value);
}

// The name of the Event in the Entry pane: "Baptism".
export function eventLabel(event: EntryEvent) {
  return ENTRY_EVENTS.find((e) => e.event === event)!.label;
}

// The Roles of the people in an Entry of the Event. No Event gives no Roles.
export function eventRoles(event: EntryEvent | null): readonly EntryRole[] {
  return ENTRY_EVENTS.find((e) => e.event === event)?.roles ?? [];
}

// The dates of an Entry of the Event. No Event gives no dates.
export function eventDates(event: EntryEvent | null): readonly EntryDate[] {
  return ENTRY_EVENTS.find((e) => e.event === event)?.dates ?? [];
}

// The label of the Role, from the Event that has it: "Father".
export function roleLabel(role: string) {
  const all = ENTRY_EVENTS.flatMap((e) => e.roles);
  return all.find((r) => r.role === role)?.label ?? null;
}

const BOOK_EVENTS: Record<BookKind, EntryEvent> = {
  kastetut: 'CHR',
  vihityt: 'MARR',
  haudatut: 'BURI',
  rippi: 'RESI',
  lasten: 'RESI'
};

// The probable Event of an entry in the Volume with this label, from its Book.
// The result is null when the label names no Book.
export function bookEvent(volume: string): EntryEvent | null {
  const kind = bookKind(volume);
  return kind === null ? null : BOOK_EVENTS[kind];
}

// The probable Event of a new Entry at the Box on the Image. First, the
// function uses the nearest Entry before it in the Volume: above it on the
// Image, or on an earlier Image. Next, it uses the Book. Else the result is
// null.
export function firstGuess(
  volume: string,
  rows: VolumeCitation[],
  at: { image: number; box: Box }
): EntryEvent | null {
  const before = rows.flatMap((r) => {
    const { link, citation } = r;
    if (link.precision !== 'entry' || citation.entryId === null) return [];
    const { event } = citation;
    if (event === null) return [];
    const above =
      link.image < at.image ||
      (link.image === at.image && link.box.top < at.box.top);
    return above ? [{ event, image: link.image, top: link.box.top }] : [];
  });
  const nearest = before.sort((a, b) =>
    a.image === b.image ? b.top - a.top : b.image - a.image
  );
  return nearest[0]?.event ?? bookEvent(volume);
}
