// The changes that an Entry would make to the tree (ADR-0033). Each date of the
// Entry is compared with the Fact of that kind of its owner, for example the
// child of a baptism. Each date gives one line in the Entry pane, with its own
// box. No line is required. Lines that add or support start ticked, and lines
// that change start unticked. The module calculates the lines again from the
// Entry and the tree each time, so it stores nothing.

import { dateSpan, gedcomDate } from './dates';
import { eventDates } from './entry-events';
import type { EntryEvent, EntryFields } from './entry-events';
import { factKindLabel, factShown, placeShown, samePlace } from './facts';
import type { Years } from './types';

// A Fact that the module compares with the Entry. `supported` is true when the
// edited Entry is already a source of the Fact.
export interface OwnFact {
  id: number;
  tag: string;
  date: string | null;
  place: string | null;
  supported?: boolean;
}

export interface FactSays {
  date: string | null;
  place: string | null;
}

// One line of the list in the Entry pane:
//
// - 'add': no such Fact exists. The line adds one with the values of the Entry.
// - 'support': the Fact (`was`) agrees. The Citation of the Entry supports it.
//   `kept` is true when the edited Entry already supports the Fact, also when
//   they do not agree. When the line stays ticked, the support stays. When a
//   person unticks it, the support stops.
// - 'change': the Fact gives less, or it is different. The line changes the
//   Fact to the values of the Entry (`now`) and supports it.
// - 'two': two or more Facts exist, and the Entry supports or agrees with none.
//   The line has no box. When the Entry supports or agrees with some of the
//   Facts, each of those Facts gets its own line by its `factId`.
export type Offer =
  | { tag: string; action: 'add'; now: FactSays }
  | {
      tag: string;
      action: 'support';
      factId: number;
      was: FactSays;
      kept?: true;
    }
  | {
      tag: string;
      action: 'change';
      factId: number;
      was: FactSays;
      now: FactSays;
    }
  | { tag: string; action: 'two' };

// A ticked line, as the Entry pane sends it. It also gives the Fact, when the
// line has one, because two Facts of a kind can each have a line. A ticked line
// without `factId` matches any line with its tag and action.
export interface Ticked {
  tag: string;
  action: 'add' | 'support' | 'change';
  factId?: number;
}

export function tickedLine(offer: Exclude<Offer, { action: 'two' }>): Ticked {
  const { tag, action } = offer;
  return 'factId' in offer
    ? { tag, action, factId: offer.factId }
    : { tag, action };
}

export function isLine(offer: Offer, t: Ticked) {
  if (offer.tag !== t.tag || offer.action !== t.action) return false;
  return (
    t.factId === undefined || ('factId' in offer && offer.factId === t.factId)
  );
}

// Lines that add or support start ticked. Lines that change start unticked.
export function tickedFirst(offer: Offer) {
  return offer.action === 'add' || offer.action === 'support';
}

// Compares the date of the Entry with the date of the Fact. The result is
// 'same', 'within', 'none' or 'other'. 'within' means that the Fact gives less,
// for example 1761 for 3.3.1761. 'none' means that the Fact gives no date.
function dateTo(entry: string, fact: string | null) {
  if (fact === null) return 'none';
  if (fact === entry) return 'same';
  const e = dateSpan(entry);
  const f = dateSpan(fact);
  if (e === null || f === null) return 'other';
  return e[0] >= f[0] && e[1] <= f[1] ? 'within' : 'other';
}

// Compares the place of the Entry with the place of the Fact. The result is
// 'same' also when the Entry has no place. 'none' means that the Fact gives no
// place.
function placeTo(entry: string | null, fact: string | null) {
  if (entry === null || samePlace(entry, fact)) return 'same';
  return fact === null ? 'none' : 'other';
}

// A 'support' line for the Fact. It is `kept` when the edited Entry already
// supports the Fact.
function supportOf(tag: string, fact: OwnFact): Offer {
  const was = { date: fact.date, place: fact.place };
  return fact.supported === true
    ? { tag, action: 'support', factId: fact.id, was, kept: true }
    : { tag, action: 'support', factId: fact.id, was };
}

// True when the Fact can agree with the Entry. Neither its date nor its place
// is different.
function agrees(now: { date: string; place: string | null }, fact: OwnFact) {
  return (
    dateTo(now.date, fact.date) !== 'other' &&
    placeTo(now.place, fact.place) !== 'other'
  );
}

// The lines for one date of the Entry, compared with the Facts of its kind.
//
// - No Fact: an 'add' line.
// - One Fact: the lines of `oneFact`. The same applies to two or more Facts
//   when the Entry supports exactly one and no other agrees.
// - Otherwise: a kept line for each supported Fact, and a 'support' line for
//   each other Fact that agrees. When there is neither, a 'two' line with no
//   box.
function offersFor(
  tag: string,
  now: { date: string; place: string | null },
  facts: OwnFact[]
): Offer[] {
  const ofTag = facts.filter((f) => f.tag === tag);
  const own = ofTag.filter((f) => f.supported === true);
  const others = ofTag.filter((f) => f.supported !== true && agrees(now, f));
  const [only, ...more] = ofTag;
  if (only === undefined) return [{ tag, action: 'add', now }];
  if (more.length === 0) return oneFact(tag, now, only);
  if (own.length === 1 && others.length === 0) {
    return oneFact(tag, now, own[0]!);
  }
  const lines = [...own, ...others].map((f) => supportOf(tag, f));
  return lines.length === 0 ? [{ tag, action: 'two' }] : lines;
}

// The lines for one date of the Entry, compared with one Fact. A different Fact
// gets a 'change' line, and also a kept line when the Entry is already its
// source. An agreeing Fact gets a 'support' line. It also gets a 'change' line
// when the Fact gives less.
function oneFact(
  tag: string,
  now: { date: string; place: string | null },
  fact: OwnFact
): Offer[] {
  const date = dateTo(now.date, fact.date);
  const place = placeTo(now.place, fact.place);
  const was = { date: fact.date, place: fact.place };
  const change: Offer = {
    tag,
    action: 'change',
    factId: fact.id,
    was,
    now: { date: now.date, place: now.place ?? fact.place }
  };
  const support = supportOf(tag, fact);
  if (date === 'other' || place === 'other') {
    return fact.supported === true ? [support, change] : [change];
  }
  return date === 'same' && place === 'same' ? [support] : [support, change];
}

// The changes that the Entry of the Event would make to the Facts of its owner.
// Each date in `fields` gives lines, with `place` in the form of a Fact place
// (null for no place). A household line gives a Residence over the `years` of
// the Volume. The edited Entry also keeps a line for each Fact that it supports
// and that no other line names.
export function entryOffers(
  event: EntryEvent | null,
  {
    fields,
    place,
    years = null
  }: { fields: EntryFields; place: string | null; years?: Years | null },
  facts: OwnFact[]
): Offer[] {
  const offers =
    event === 'RESI'
      ? residenceOffers(place, years, facts)
      : eventDates(event).flatMap(({ key, tag }) => {
          const date = fields[key];
          return date === null ? [] : offersFor(tag, { date, place }, facts);
        });
  return [...offers, ...keptBesides(offers, facts)];
}

// Kept lines for the Facts that the edited Entry supports and that no line
// names. This happens when a person emptied a date or changed the kind. The
// person can untick these lines.
function keptBesides(offers: Offer[], facts: OwnFact[]): Offer[] {
  const named = new Set(
    offers.flatMap((o) => ('factId' in o ? [o.factId] : []))
  );
  return facts
    .filter((f) => f.supported === true && !named.has(f.id))
    .map((f) => supportOf(f.tag, f));
}

// True when the date of a Fact can fall in the years. A Fact with no date can.
function overlaps(date: string | null, years: Years) {
  if (date === null) return true;
  const span = dateSpan(date);
  if (span === null) return false;
  return span[0] <= years.to * 10000 + 1231 && span[1] >= years.from * 10000;
}

// The Residence lines of a household line. There are none without a place or
// years.
//
// - When the edited Entry already supports a Residence, the line keeps it as a
//   source, whatever its years. If a person moved its place in the tree, the
//   line offers to change the place back. But if another Residence at the place
//   and in the years agrees, the line offers support to that Residence instead.
// - When the Entry supports no Residence, the line supports one at the same
//   place and in the years.
// - Otherwise the line adds a Residence from the first year of the Volume to
//   its last year.
function residenceOffers(
  place: string | null,
  years: Years | null,
  facts: OwnFact[]
): Offer[] {
  if (place === null || years === null) return [];
  const resi = facts.filter((f) => f.tag === 'RESI');
  const own = resi.filter((f) => f.supported === true);
  const same = resi.find(
    (f) =>
      f.supported !== true &&
      samePlace(f.place, place) &&
      overlaps(f.date, years)
  );
  const kept = own.map((f) => supportOf('RESI', f));
  if (same !== undefined) return [...kept, supportOf('RESI', same)];
  if (own.some((f) => samePlace(f.place, place))) return kept;
  const [moved] = own;
  if (moved !== undefined) {
    const was = { date: moved.date, place: moved.place };
    const now = { date: moved.date, place };
    return [
      ...kept,
      { tag: 'RESI', action: 'change', factId: moved.id, was, now }
    ];
  }
  const span = `BET ${years.from} AND ${years.to}`;
  return [{ tag: 'RESI', action: 'add', now: { date: span, place } }];
}

// Writes the place of the Entry in the form of a Fact place (ADR-0024). The
// form is the place as the book writes it, then the parish, then the country:
// "Esimerkkilä 2, Juva, Suomi". A place that ends in "Suomi" is complete, and
// the function keeps it as typed. In a place that ends in "Finland", "Suomi"
// replaces "Finland". A place that ends in the parish gets only the country.
// The result is null when there is no place.
export function entryPlace(fields: EntryFields, parish: string | null) {
  const { place } = fields;
  if (place === null) return null;
  const parts = place
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p !== '');
  const last = parts.at(-1)?.toLowerCase();
  if (last === 'suomi') return parts.join(', ');
  if (last === 'finland') return [...parts.slice(0, -1), 'Suomi'].join(', ');
  const named = parish !== null && last === parish.toLowerCase();
  return [...parts, named ? null : parish, 'Suomi']
    .filter((p) => p !== null)
    .join(', ');
}

// The kind of the Fact, then the Fact as the Facts list of the person panel
// shows it.
function shownFact(kind: string, says: FactSays) {
  const said = factShown({ ...says, address: null, value: null });
  if (said === null) return kind;
  // Without a date, the place would look like a part of the kind.
  return says.date === null ? `${kind} · ${said}` : `${kind} ${said}`;
}

function dateWords(date: string | null) {
  return date === null ? 'no date' : gedcomDate(date);
}

// The words for the changed parts of the Fact: its date, its place, or both.
function changeWords(was: FactSays, now: FactSays) {
  const parts = [];
  if (was.date !== now.date) {
    parts.push(`${dateWords(was.date)} → ${dateWords(now.date)}`);
  }
  if (was.place !== now.place) {
    parts.push(
      was.place === null
        ? `at ${placeShown(now.place)}`
        : `place ${placeShown(was.place)} → ${placeShown(now.place)}`
    );
  }
  return parts.join(', ');
}

// The words of a line in the Entry pane. An 'add' or 'support' line writes the
// Fact as the Facts list of the person panel does: "Add fact: Birth 3.3.1761 ·
// Esimerkkilä 2, Juva", "Source for: Christening 5.3.1761". A kept line has the
// same words, and its box shows the support. A 'change' line tells the change:
// "Change fact: Birth 1761 → 3.3.1761". A 'two' line says "Two Births: none
// matches".
export function offerWords(offer: Offer) {
  const kind = factKindLabel(offer.tag);
  switch (offer.action) {
    case 'add':
      return `Add fact: ${shownFact(kind, offer.now)}`;
    case 'support':
      return `Source for: ${shownFact(kind, offer.was)}`;
    case 'change':
      return `Change fact: ${kind} ${changeWords(offer.was, offer.now)}`;
    case 'two':
      return `Two ${kind}s: none matches`;
  }
}
