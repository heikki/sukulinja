// The typed fields of an Entry from a MyHeritage record or from its
// Transcription. The fields of the record have Finnish labels, such as
// "Ristiäiset" or "Sivu". In the client, only this file knows those labels.

import { isoDate, transcribedDate } from '@/shared/dates';
import { eventDates } from '@/shared/entries/events';
import type { EntryEvent, EntryFields, RecordView } from '@/shared/types';

import { NO_TYPED, typedOf } from './lines';
import type { TypedFields } from './lines';

const RECORD_DATES: Partial<
  Record<EntryEvent, Partial<Record<'date' | 'lifeDate', string[]>>>
> = {
  CHR: {
    lifeDate: ['Syntymä', 'Syntymäpäivä', 'Syntymäaika'],
    date: ['Ristiäiset']
  },
  MARR: { date: ['Avioliitto'] },
  BURI: { lifeDate: ['Kuolema', 'Kuolinpäivä'], date: ['Hautaus'] }
};

// The home of the people in the record of a household line: its farm, village
// and parish, then Suomi, as in "Tuorila, Wäisälä, Pieksämäki, Suomi". The
// Facts of the tree write a place in this form (ADR-0024), so the Fact at that
// place matches it. A part that the record does not give is left out. Other
// records name only the parish, which is not a place.
function recordPlace(event: EntryEvent | null, record: RecordView) {
  if (event !== 'RESI') return '';
  function value(label: string) {
    return record.fields.find((f) => f.label === label)?.value.trim() ?? '';
  }
  const parts = [value('Maatila'), value('Kylä'), value('Hallintoalue')];
  const given = parts.filter((p) => p !== '');
  return given.length === 0 ? '' : [...given, 'Suomi'].join(', ');
}

function recordPage(record: RecordView) {
  const sivu = record.fields.find((f) => f.label === 'Sivu')?.value ?? '';
  return /^\s*0*(?<n>[1-9]\d{0,5})\s*$/.exec(sivu)?.groups?.n ?? '';
}

// The dates of an Entry of the Event from a MyHeritage record, in the form of
// the Entry pane ("3.3.1795"). Also the place of a household line, and the page
// number of a rippikirja ("Sivu: 12"). A field that the record does not give is
// left out.
export function recordTyped(
  event: EntryEvent | null,
  record: RecordView | null
): TypedFields {
  if (event === null || record === null) return NO_TYPED;
  const labels = RECORD_DATES[event] ?? {};
  const typed = {
    ...NO_TYPED,
    place: recordPlace(event, record),
    page: recordPage(record)
  };
  for (const { key } of eventDates(event)) {
    const named = labels[key] ?? [];
    const value = record.fields.find((f) => named.includes(f.label))?.value;
    const iso = value === undefined ? null : transcribedDate(value);
    if (iso !== null) typed[key] = isoDate(iso);
  }
  return typed;
}

// Reads the "Label: value" lines of a Transcription back as its fields. A
// converted reference writes its record into these lines (ADR-0016).
function textRecord(text: string): RecordView {
  const fields = text.split('\n').flatMap((line) => {
    const at = line.indexOf(': ');
    if (at <= 0) return [];
    return [{ label: line.slice(0, at).trim(), value: line.slice(at + 2) }];
  });
  return { name: '', fields, household: [] };
}

// The fields of an Entry for an edit: the saved fields, or the fields of its
// Transcription when none are saved. So the pane offers the agreeing Facts of
// the tree as the Facts of the Entry.
export function editedTyped(
  event: EntryEvent | null,
  saved: EntryFields | null,
  text: string
): TypedFields {
  const typed = typedOf(saved);
  const { page, ...says } = typed;
  if (Object.values(says).some((v) => v !== '')) return typed;
  const read = recordTyped(event, textRecord(text));
  return page === '' ? read : { ...read, page };
}
