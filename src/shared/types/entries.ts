// The types of an Entry (ADR-0026, ADR-0033). The rules of an Entry are in
// shared/entries.

import type { PersonName } from './tree';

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

// A person that the Entry names and that is not in the tree yet (ADR-0033). The
// save makes the person from the name. Until then, `personId` is below zero and
// stands for the person in InEntry.
export interface Newcomer {
  personId: number;
  name: PersonName;
}

// The Role is one of the Roles of its Event, or none. A `personId` below zero
// is a Newcomer.
export interface InEntry {
  personId: number;
  role: string | null;
}
