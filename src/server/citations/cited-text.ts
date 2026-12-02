// A short text of the reference of a Citation, as the panel and the Scan viewer
// show it.

import { bookLabel } from '@/common/books';
import { gedcomDate, isoDate } from '@/common/dates';

import type { BookRef } from './references';

// Gives "Parish · book and years · page", from the values of the reference.
// Lines break only after a dot.
export function describeRef(ref: BookRef) {
  const named = [ref.parish, bookLabel(ref, ref.page)].filter(
    (s) => s !== null
  );
  return named.length === 0 ? null : named.join('\u00a0· ');
}

// The location in its Volume that the reference points to: the page, else the
// date of the entry.
export function entryOf(ref: BookRef) {
  if (ref.page !== null) return `p.\u00a0${ref.page}`;
  return ref.date === null ? null : isoDate(ref.date);
}

// The `entry` is the location in the Volume that the reference points to
// (`book`), or the Image that a Citation of an Image cites (`stored`). The
// `referenceEntry` is the location that the reference gives: its page or date.
// For a Citation of an Image, it is the page number of its Entry, else the date
// of its Event (ADR-0039).
export function entriesOf(
  book: BookRef | null,
  stored: { image: number } | null,
  {
    entryBookPage,
    entryDate
  }: {
    entryBookPage: number | null;
    entryDate: string | null;
  }
) {
  if (book !== null) {
    const entry = entryOf(book);
    return { entry, referenceEntry: entry };
  }
  if (stored === null) return { entry: null, referenceEntry: null };
  const entry = `Image\u00a0${stored.image}`;
  if (entryBookPage !== null) {
    return { entry, referenceEntry: `p.\u00a0${entryBookPage}` };
  }
  return {
    entry,
    referenceEntry: entryDate === null ? null : gedcomDate(entryDate)
  };
}
