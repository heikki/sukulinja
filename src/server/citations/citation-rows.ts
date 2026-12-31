// One row of the Citations of a person, as the panel shows it. The module
// reads the row of the database into a CitationRow, and sorts the rows: church
// books first, by their first year.

import { addressOf, volumeYears } from '@/server/books';
import { citationText } from '@/server/common/text';
import { isEntryEvent } from '@/shared/entries/events';
import type { CitationRow, EntryFields, Link } from '@/shared/types';

import type { Annotation } from './annotations';
import { describeRef, entriesOf } from './cited-text';
import type { BookRef, References } from './references';

export interface CitationDbRow {
  id: number;
  personId: number;
  source: string | null;
  page: string | null;
  text: string | null;
  // The value is null when it supports none.
  supports: string | null;
  // The Entry that it cites (ADR-0026), or null.
  entryId: number | null;
  entryRole: string | null;
  entryEvent: string | null;
  entryDate: string | null;
  entryLifeDate: string | null;
  entryPlace: string | null;
  entryBookPage: number | null;
  role: string | null;
  annotation: Annotation;
}

function idsOf(list: string | null) {
  if (list === null) return [];
  return list
    .split(',')
    .map(Number)
    .sort((a, b) => a - b);
}

// It has its Church-book reference, or the stored Link for a Citation of an
// Astia Image.
export interface Cited<R extends BookRef = BookRef> {
  row: CitationDbRow;
  book: R | null;
  stored: EntryLink | null;
}

type EntryLink = Link & { precision: 'entry' };

// The result is null for other Citations.
export function storedLink(
  row: CitationDbRow,
  book: BookRef | null
): EntryLink | null {
  const { link } = row.annotation;
  if (book !== null || link === null) return null;
  const { volumeId, volume, image, fileId, box, by } = link;
  if (image === undefined || fileId === undefined || box === undefined) {
    return null;
  }
  const at = addressOf(volumeId, fileId);
  const certainty = by === 'hand' ? 'hand' : 'match';
  return { volumeId, volume, ...at, precision: 'entry', image, box, certainty };
}

// The Event of its Entry, when the Entry pane offers that Event. Else the
// result is null.
function eventOf(row: CitationDbRow) {
  return isEntryEvent(row.entryEvent) ? row.entryEvent : null;
}

function fieldsOf(row: CitationDbRow): EntryFields | null {
  if (row.entryId === null) return null;
  return {
    date: row.entryDate,
    lifeDate: row.entryLifeDate,
    place: row.entryPlace,
    page: row.entryBookPage
  };
}

// It is a record that the port reads into fields, or its text.
export function citationOf<R extends BookRef>(references: References<R>) {
  return function toCitation({ row, book, stored }: Cited<R>) {
    const record = references.recordOf(row);
    const citation: CitationRow = {
      id: row.id,
      source: row.source,
      reference: book === null ? null : describeRef(book),
      ...entriesOf(book, stored, row),
      page: row.page,
      record,
      text:
        record !== null || row.text === null
          ? null
          : citationText(row.text).trim(),
      churchBook: book !== null || stored !== null,
      // All Citations of one Entry share its Box.
      recordKey:
        row.entryId === null
          ? book === null
            ? `citation ${row.id}`
            : references.recordKey(book)
          : `entry ${row.entryId}`,
      citedPage: book?.page ?? null,
      cited:
        book === null
          ? null
          : { parish: book.parish, kind: book.kind, years: book.years },
      supports: idsOf(row.supports),
      entryId: row.entryId,
      event: eventOf(row),
      fields: fieldsOf(row),
      role: row.entryRole
    };
    return citation;
  };
}

// The order: church books by their first year, a Citation of an Astia Image by
// the first year of its Volume, then the others in the recorded order.
function isChurchBook(c: Cited) {
  return c.book !== null || c.stored !== null;
}

function yearOf(c: Cited) {
  const years =
    c.stored === null ? c.book?.years : volumeYears(c.stored.volume).years;
  return years?.from ?? Infinity;
}

export function churchBooksFirst(a: Cited, b: Cited) {
  if (isChurchBook(a) !== isChurchBook(b)) return isChurchBook(a) ? -1 : 1;
  return yearOf(a) - yearOf(b);
}

// A person that cites the same record twice is in the list once.
export function onePerRecord<T extends { row: CitationDbRow }>(cited: T[]) {
  const seen = new Set<string>();
  return cited.filter(({ row }) => {
    const key = `${row.personId} ${row.page}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
