// The typed fields of a pending Entry in its Entry pane, and the lines that
// list their changes to the tree (ADR-0033). The state asks the server for the
// lines when the Entry changes. Each line has its start tick unless a person
// pressed its box.

import { signal } from '@lit-labs/signals';

import type { DatasetApi, InEntry } from '@/client/common/data/dataset-api';
import { Latest } from '@/client/common/state/store';
import {
  gedcomDate,
  isoDate,
  transcribedDate,
  TYPED_DATE_FORMS,
  typedDate
} from '@/shared/dates';
import { eventDates, NO_FIELDS } from '@/shared/entries/events';
import { tickedFirst, tickedLine } from '@/shared/entries/offers';
import type { Offer, Ticked } from '@/shared/entries/offers';
import type { EntryLines } from '@/shared/operations';
import type { Box, EntryEvent, EntryFields, RecordView } from '@/shared/types';

// Dates are in the form of the app ("3.3.1761"), and '' means none.
export type TypedFields = Record<keyof EntryFields, string>;

export const NO_TYPED: TypedFields = {
  date: '',
  lifeDate: '',
  place: '',
  page: ''
};

export function lineKey(line: Offer) {
  const fact = 'factId' in line ? ` ${line.factId}` : '';
  return `${line.tag} ${line.action}${fact}`;
}

function typedOf(fields: EntryFields | null): TypedFields {
  const { date, lifeDate, place, page } = fields ?? NO_FIELDS;
  return {
    date: date === null ? '' : gedcomDate(date),
    lifeDate: lifeDate === null ? '' : gedcomDate(lifeDate),
    place: place ?? '',
    page: page === null ? '' : String(page)
  };
}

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

function cleaned(text: string) {
  const trimmed = text.trim().replaceAll(/\s+/g, ' ');
  return trimmed === '' ? null : trimmed;
}

// A date that cannot be read is left out.
export function fieldsOf(event: EntryEvent | null, typed: TypedFields) {
  const fields: EntryFields = {
    ...NO_FIELDS,
    place: cleaned(typed.place),
    page: pageTyped(typed.page) ?? null
  };
  for (const { key } of eventDates(event)) {
    const text = cleaned(typed[key]);
    fields[key] = text === null ? null : typedDate(text);
  }
  return fields;
}

// The typed page number: null for none, undefined for a value that is not a
// number.
function pageTyped(text: string) {
  const page = cleaned(text);
  if (page === null) return null;
  return /^[1-9]\d{0,5}$/.test(page) ? Number(page) : undefined;
}

// The typed fields that the app cannot read: a date of the Event that is not a
// date, or a page that is not a number. The Entry pane marks them. The save
// refuses them.
export function unreadFields(
  event: EntryEvent | null,
  typed: TypedFields
): Array<keyof TypedFields> {
  const dates = eventDates(event).filter(
    ({ key }) => cleaned(typed[key]) !== null && typedDate(typed[key]) === null
  );
  const page = pageTyped(typed.page) === undefined ? ['page' as const] : [];
  return [...dates.map(({ key }) => key), ...page];
}

// The result is null when all can be saved.
export function datesRefusal(event: EntryEvent | null, typed: TypedFields) {
  const [wrong] = unreadFields(event, typed);
  if (wrong === undefined) return null;
  if (wrong === 'page') return 'Page: write the page as a number.';
  const { label } = eventDates(event).find((d) => d.key === wrong)!;
  return `${label}: write the date as ${TYPED_DATE_FORMS}.`;
}

// A line of the Entry pane, with its box as it shows: pressed, or its start
// tick. Two Facts of one kind have no box.
export type EntryLine =
  | { offer: Offer & { action: 'two' } }
  | { offer: Exclude<Offer, { action: 'two' }>; key: string; ticked: boolean };

export function shownLines(
  offers: Offer[],
  ticks: Record<string, boolean>
): EntryLine[] {
  return offers.map((offer) => {
    if (offer.action === 'two') return { offer };
    const key = lineKey(offer);
    return { offer, key, ticked: ticks[key] ?? tickedFirst(offer) };
  });
}

function tickedOf(offers: Offer[], ticks: Record<string, boolean>): Ticked[] {
  return shownLines(offers, ticks).flatMap((line) =>
    'ticked' in line && line.ticked ? [tickedLine(line.offer)] : []
  );
}

interface LinesAsked {
  volumeId: string;
  entryId?: number;
  event: EntryEvent | null;
  people: InEntry[];
  fields: TypedFields;
}

// The lines for the pending Entry. The state asks for them again when the Entry
// changes. Only one request runs at a time, and the last request wins. The save
// uses the shown data: the lines and the last Change at the time of the lines
// (ADR-0037).
export function entryLines(api: DatasetApi) {
  const offers = signal<Offer[]>([]);
  const latest = new Latest();
  let last = '';
  let shown: { key: string; lines: EntryLines } | null = null;
  let coming: {
    key: string;
    lines: Promise<EntryLines | null | undefined>;
  } | null = null;

  function askedOf({ volumeId, entryId, event, people, fields }: LinesAsked) {
    return {
      volumeId,
      ...(entryId === undefined ? {} : { entryId }),
      event,
      people,
      fields: fieldsOf(event, fields)
    };
  }

  // Asks for the lines of the Entry, unless a request for it runs.
  function ask(entry: LinesAsked) {
    const asked = askedOf(entry);
    const key = JSON.stringify(asked);
    if (key === last) return;
    last = key;
    const lines = latest.run(
      async (abort) => await api.entryOffers(asked, abort)
    );
    coming = { key, lines };
    void lines.then((got) => {
      if (got === undefined) return;
      if (coming?.lines === lines) coming = null;
      shown = got === null ? null : { key, lines: got };
      offers.set(got?.offers ?? []);
    });
  }

  function clear() {
    latest.stop();
    last = '';
    shown = null;
    coming = null;
    offers.set([]);
  }

  // The lines for the save of the Entry, with the pressed boxes, and the last
  // Change at the time of the list. These are the shown lines or the coming
  // lines. When the shown lines are for an older form of the Entry, the state
  // asks for new lines now.
  async function ticked(entry: LinesAsked, ticks: Record<string, boolean>) {
    const asked = askedOf(entry);
    const key = JSON.stringify(asked);
    const lines =
      (shown?.key === key ? shown.lines : null) ??
      (coming?.key === key ? await coming.lines : null) ??
      (await api.entryOffers(asked));
    return { ticked: tickedOf(lines.offers, ticks), seen: lines.seen };
  }

  return { offers, ask, clear, ticked };
}

// On a spread, the half with the middle of the Box gives the left or right
// page. When the width of the Image is not known, the page is the left page.
// The result is '' when there is no page.
export function pageOfBox(pages: number[], box: Box, width: number | null) {
  if (pages.length === 0) return '';
  const right =
    pages.length > 1 && width !== null && box.left + box.width / 2 > width / 2;
  return String(right ? pages[1] : pages[0]);
}
