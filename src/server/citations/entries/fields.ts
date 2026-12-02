// The stored dates, place and page number of an Entry (ADR-0033, ADR-0039). The
// Entry stores only the dates of its Event, and the app must be able to read
// each date. The page is a whole number, as entryFieldsOf reads it.

import { gedcomDate, typedDate } from '@/common/dates';
import { eventDates } from '@/common/entry-events';
import type { EntryEvent, EntryFields } from '@/common/entry-events';

// The trimmed field, or null when it is empty.
function said(value: string | null) {
  const kept = value?.trim() ?? '';
  return kept === '' ? null : kept;
}

// The fields that an Entry of the Event keeps: its own dates, its place and its
// page number. A date of another Event, from an earlier choice of kind, goes.
export function keptFields(
  event: EntryEvent | null,
  fields: EntryFields
): EntryFields {
  const keys = new Set(eventDates(event).map((d) => d.key));
  return {
    date: keys.has('date') ? said(fields.date) : null,
    lifeDate: keys.has('lifeDate') ? said(fields.lifeDate) : null,
    place: said(fields.place),
    page: fields.page
  };
}

// The reason why the fields cannot be stored: a date that the app cannot read
// back in the GEDCOM form. The result is null when the fields can be stored.
export function fieldsRefusal(fields: EntryFields) {
  for (const date of [fields.date, fields.lifeDate]) {
    if (date !== null && typedDate(gedcomDate(date)) !== date) {
      return `"${date}" isn't a date the Entry pane can write.`;
    }
  }
  return null;
}
