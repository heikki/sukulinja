// Reads MyHeritage record citations. MyHeritage keeps a transcription in
// DATA/TEXT of the citation. The module reads it into fields for display. It
// also reads the church-book reference, which the app maps to a scan.

import { transcribedDate } from '@/common/dates';
import type { HouseholdMember, RecordField, RecordView } from '@/common/types';

import {
  bookKind,
  citationText,
  decodeFully,
  stripParens,
  stripTags,
  yearRange
} from '../text';
import type { BookKind, Years } from '../text';

// MyHeritage collections that cite Finnish church books.
export const RIPPI_COLLECTION = '10509';
export const BAPTISM_COLLECTION = '30233';
const CHURCH_COLLECTIONS = new Set([
  RIPPI_COLLECTION,
  BAPTISM_COLLECTION,
  '30200'
]);

export interface ChurchBookRef {
  url: string;
  collection: string;
  parish: string | null;
  kind: BookKind | null;
  years: Years | null;
  page: number | null;
  // The names of villages and farms. They help to choose among Volumes that are
  // split by village.
  places: string[];
  // The MyHeritage record number in the collection. It identifies the film.
  recordId: number | null;
  // The person of the record: the principal of a rippikirja record, or the
  // person or couple of an index entry.
  name: string | null;
  // The event date of an index reference, with the precision of the text:
  // YYYY-MM-DD, YYYY-MM or YYYY. It is null for rippikirja references.
  date: string | null;
  // The principal, as the household table of the record lists the principal. It
  // helps to tell the principal from namesakes on the scan, because many
  // entries give only a first name. When the table gives no birth date, or
  // there is no table, the birth date of the record is used. The value is null
  // when there is neither, and for index references.
  household: Household | null;
  // The other people of an index entry, by their part in it. For a baptism,
  // these are the child and the parents. The cited person can be any of them.
  // The list is empty for rippikirja references.
  named: EntryName[];
}

export interface EntryName {
  relation: 'child' | 'father' | 'mother' | 'spouse';
  name: string;
}

export interface Household {
  born: string | null;
  // The relation to the household head, as MyHeritage writes it ("Tytär").
  relation: string | null;
  // The household head. When there is no head, a person near the principal with
  // a full name.
  with: string | null;
  // The whole table in the order of the book, with the principal. These are the
  // people to look for on the scan near the principal.
  members: HouseholdMember[];
}

// The Role of the person in a baptism index entry. MyHeritage gives each person
// a suffix in the address of the entry ("-", "-F", "-M"). The export writes it
// under ROLE ("30233:548464-F:"). The result is null for other values.
export function indexRoleOf(role: string | null) {
  const suffix = new RegExp(`^${BAPTISM_COLLECTION}:\\d+-(?<s>[A-Z]*):`).exec(
    role ?? ''
  )?.groups?.s;
  if (suffix === undefined) return null;
  return { '': 'CHIL', 'F': 'FATH', 'M': 'MOTH' }[suffix] ?? null;
}

export function collectionOf(url: string) {
  return /collection-(?<c>\d+)/.exec(url)?.groups?.c ?? null;
}

function recordIdOf(url: string) {
  const id = /[?&]itemId=(?<id>\d+)/.exec(url)?.groups?.id;
  return id === undefined ? null : Number(id);
}

const LABELS = [
  'Kirja',
  'Piirikunta',
  'Sivu',
  'Hallintoalue',
  'säilytyspaikka',
  'Kylä',
  'Maatila',
  'Katso'
];

// Reads the value of a label. Double-escaped citations lose the colons: "Sivu47
// HallintoaluePieksämäki".
//
// The labels do not include "Maa", which is always first, because it would
// match inside "Maaseurakunta". A value also stops at a repeat of its own
// label. Thus an empty "Kirja: " header does not take the
// "…FinlandKirjaRippikirja" after it. The value takes one character before this
// check. Thus a name that starts with its label ("Kylä:Kyläniemi") stays whole.
function field(text: string, label: string) {
  const re = new RegExp(
    `${label}:?[ \\t]*(?<v>[^\\n\\t]+?)(?=(?:${LABELS.join('|')})|\\n|\\t|$)`,
    'g'
  );
  let value: string | null = null;
  for (const m of text.matchAll(re)) {
    const v = m.groups!.v!.trim();
    if (v !== '') value = v;
  }
  return value;
}

// Reads the farm and the village from a residence. In "Asuinpaikka:
// päivämäärien 1867 ja 1879 välissä - Pekola No. 11, Wehmais, Mikkeli
// Maaseurakunta, Mikkeli (St. Michel), Finland", the names before the parish
// are the farm and the village.
function residencePlaces(text: string, parish: string | null) {
  const place = /Asuinpaikka:[^\n]*?\s-\s(?<p>[^\n]+)/.exec(text)?.groups?.p;
  if (place === undefined) return [];
  const parts = place.split(',').map((x) => stripParens(x));
  const end = parish === null ? -1 : parts.indexOf(parish);
  return end > 0 ? parts.slice(0, end) : [];
}

// The row of the principal in the household table, and the head of the
// household. A table without a head ("Perheenpää") is a part of a household,
// for example the family of a married son. Then the first member with a full
// name replaces the head.
function householdOf(raw: string, name: string | null): Household | null {
  const members = readHousehold(decodeFully(raw));
  const self = members.find((m) => m.name === name);
  if (self === undefined) return null;
  const head = members.find((m) => m.relation === 'Perheenpää');
  const beside =
    head !== undefined && head !== self
      ? head
      : members.find((m) => m !== self && /\s/.test(m.name));
  return {
    born: self.born,
    relation: self.relation,
    with: beside?.name ?? null,
    members
  };
}

// Adds the birth date of the record when the household table gives none, or
// when there is no table. The date helps to tell the principal from a namesake
// on the scan.
function withBorn(household: Household | null, text: string) {
  if (household?.born !== null && household?.born !== undefined) {
    return household;
  }
  const born = readFields(text).fields.find(
    (f) => f.label === 'Syntymäpäivä' || f.label === 'Syntymäaika'
  )?.value;
  if (born === undefined || born === '') return household;
  return household === null
    ? { born, relation: null, with: null, members: [] }
    : { ...household, born };
}

function parseRippiRef(url: string, text: string, raw: string): ChurchBookRef {
  const name = recordName(text);
  const book = field(text, 'Kirja');
  const rawParish = field(text, 'Hallintoalue');
  const parish = rawParish === null ? null : stripParens(rawParish);
  const page = field(text, 'Sivu');
  const named = [field(text, 'Kylä'), field(text, 'Maatila')];
  return {
    url,
    collection: RIPPI_COLLECTION,
    parish,
    kind: book === null ? null : bookKind(book),
    years: book === null ? null : yearRange(book),
    page: page === null || !/^\d+/.test(page) ? null : parseInt(page, 10),
    places: [
      ...named.filter((x) => x !== null),
      ...residencePlaces(text, parish)
    ],
    recordId: recordIdOf(url),
    name,
    date: null,
    household: withBorn(householdOf(raw, name), text),
    named: []
  };
}

// Reads a reference of an index from FamilySearch: "Ristiäiset: 29. Marras 1829
// - Mikkeli, …"
function parseIndexRef(
  url: string,
  collection: string,
  text: string
): ChurchBookRef {
  const event =
    /(?<ev>Ristiäiset|Syntymä|Avioliitto|Kaste)\s*:\s*(?<date>[^\n]*?)\s+-\s+(?<place>[^,\n]+)/.exec(
      text
    )?.groups;
  return {
    url,
    collection,
    parish: event === undefined ? null : stripParens(event.place!),
    kind: event === undefined ? null : indexKind(event.ev!),
    years: event === undefined ? null : yearRange(event.date!),
    page: null,
    places: [],
    // Another collection gives the numbers. The app knows the films only from
    // rippi records.
    recordId: null,
    name: recordName(text),
    date: event === undefined ? null : transcribedDate(event.date!),
    household: null,
    named: entryNames(text)
  };
}

// MyHeritage labels the people of an entry from the side of the cited person,
// and not exactly. On the citation of a parent for a baptism, the father and
// the mother of the child can have the labels "Puolison isä" and "Puolison
// äiti".
const ENTRY_RELATIONS: Record<string, EntryName['relation']> = {
  'Lapsi': 'child',
  'Tytär': 'child',
  'Poika': 'child',
  'Isä': 'father',
  'Puolison isä': 'father',
  'Äiti': 'mother',
  'Puolison äiti': 'mother',
  'Puoliso': 'spouse',
  'Aviomies': 'spouse',
  'Vaimo': 'spouse'
};

function entryNames(text: string) {
  const named: EntryName[] = [];
  for (const { label, value } of readFields(text).fields) {
    const relation = ENTRY_RELATIONS[label];
    const seen = named.some((n) => n.relation === relation && n.name === value);
    if (relation !== undefined && !seen) named.push({ relation, name: value });
  }
  return named;
}

function recordName(text: string) {
  const name = readFields(text).name;
  return name === '' ? null : name;
}

// The date of the event of an index record, a baptism or a marriage, as
// transcribedDate reads it. The result is null when there is only a birth date,
// or no date.
export function indexEventDateOf(text: string) {
  const date =
    /(?:Ristiäiset|Kaste|Avioliitto)\s*:\s*(?<date>[^\n]*?)\s+-\s+[^,\n]+/.exec(
      text
    )?.groups?.date;
  return date === undefined ? null : transcribedDate(date);
}

function indexKind(event: string): BookKind {
  return event === 'Avioliitto' ? 'vihityt' : 'kastetut';
}

export function parseChurchBookRef(url: string, raw: string) {
  const collection = collectionOf(url) ?? '?';
  const text = citationText(raw);
  return collection === RIPPI_COLLECTION
    ? parseRippiRef(url, text, raw)
    : parseIndexRef(url, collection, text);
}

// The page that holds the reference of a Citation. This is the page of the
// Citation. When the MyHeritage export left the page out, the function makes a
// link to the record that ROLE names. ROLE gives the collection and the itemId
// of the record, the same as on its page ("10509:25272880-:…"). The result is
// null when there is neither.
export function referencePageOf(page: string | null, role: string | null) {
  if (page !== null && collectionOf(page) !== null) return page;
  const named = /^(?<c>\d+):(?<item>\d+-[A-Z]*):/.exec(role ?? '')?.groups;
  if (named === undefined || !CHURCH_COLLECTIONS.has(named.c!)) return page;
  const item =
    named.c === BAPTISM_COLLECTION
      ? named.item!.replace(/-[A-Z]*$/u, '')
      : named.item!;
  return `https://www.myheritage.com/research/collection-${named.c}/?itemId=${item}&action=showRecord`;
}

// The Church-book reference of a Citation, or null. A Citation has one when its
// page, or the record that its ROLE names, links into a church-book collection.
// This is the only rule that the app uses to find church books.
export function churchBookRefOf(
  given: string | null,
  text: string | null,
  role: string | null = null
) {
  const page = referencePageOf(given, role);
  if (page === null || !/^https?:/.test(page)) return null;
  const collection = collectionOf(page);
  return collection !== null && CHURCH_COLLECTIONS.has(collection)
    ? parseChurchBookRef(page, text ?? '')
    : null;
}

// The key of the citations that get a Conversion of the reference. With a
// Record number, these are all citations of the record. Otherwise, these are
// all citations of the URL.
export function recordKey(ref: { url: string; recordId: number | null }) {
  return ref.recordId === null ? `url ${ref.url}` : recordIdKey(ref.recordId);
}

// The recordKey of every reference to the record.
export function recordIdKey(recordId: number) {
  return `record ${recordId}`;
}

// The parts of the reference that a Conversion needs: the URL and the Record
// number. The function does not read the text of the citation. The result is
// null in the same cases as churchBookRefOf.
export function linkedRefOf(given: string | null, role: string | null = null) {
  const page = referencePageOf(given, role);
  if (page === null || !/^https?:/.test(page)) return null;
  const collection = collectionOf(page);
  if (collection === null || !CHURCH_COLLECTIONS.has(collection)) return null;
  const recordId = collection === RIPPI_COLLECTION ? recordIdOf(page) : null;
  return { url: page, recordId };
}

// ---------------------------------------------------------------- display

// The labels that MyHeritage writes before a value ("Syntymäpäivä: 1757"). A
// label often follows the previous value with no space ("1757Asuinpaikka: …").
// A colon must follow the label. Thus a label inside a longer word or a name
// does not match.
const FIELD_LABELS = [
  'Syntymäpäivä',
  'Syntymäaika',
  'Syntymä',
  'Sukupuoli',
  'Ristiäiset',
  'Avioliitto',
  'Kuolinpäivä',
  'Kuolema',
  'Hautaus',
  'Viimeinen asuinpaikka',
  'Asuinpaikka',
  'Puolison isä',
  'Puolison äiti',
  'Puoliso',
  'Isän syntymäpaikka',
  'Äidin syntymäpaikka',
  'Äidin syntymä',
  'Isä',
  'Äiti',
  'Vanhemmat',
  'Vanhempi',
  'Sisarukset',
  'Sisarus',
  'Sisar',
  'Veli',
  'Lapset',
  'Lapsi',
  'Tytär',
  'Poika',
  'Aviomies',
  'Vaimo',
  'Suhde',
  'Sukulaiset',
  'Perhe',
  'Ikä kuollessa',
  'Ikä',
  'Ammatti',
  'Siviilisääty',
  'Occupation of father',
  'Occupation of mother',
  'Parents residence',
  'Kirja',
  'Maa',
  'Piirikunta',
  'Maatila',
  'Hallintoalue',
  'Sivu',
  'Kylä',
  'säilytyspaikka',
  'Kunta',
  'Valtio',
  'Päivämäärä',
  'Huomautukset',
  'Lähde',
  'Indeksoinnin projekti- (sarja-) numero',
  'Järjestelmälähde',
  'GS filminumero',
  'Viitenumero'
];

// The labels that tell the location of the record, not its content. The display
// hides them.
const HIDDEN_LABELS = new Set([
  'Maa',
  'Piirikunta',
  'säilytyspaikka',
  'Indeksoinnin projekti- (sarja-) numero',
  'Järjestelmälähde',
  'GS filminumero',
  'Viitenumero'
]);

const FIELD_RE = new RegExp(
  `(?<label>${FIELD_LABELS.map((l) => l.replace(/[()]/g, '\\$&')).join('|')}):`,
  'gu'
);

// The household table comes after the fields. "Katso talouden jäseniä" ("see
// the members of the household") links to it.
const HOUSEHOLD_HEAD =
  /Suhde perheenpäähän; Nimi; Syntymä(?<alt>; Ehdotetut vaihtoehdot)?/;

function readFields(text: string) {
  const end = text.search(/Katso\s*talou|(?:Talous\s*)?Suhde perheenpäähän;/);
  const body = end < 0 ? text : text.slice(0, end);
  const marks = [...body.matchAll(FIELD_RE)];
  const name = (marks.length === 0 ? body : body.slice(0, marks[0]!.index))
    .split('\n')[0]!
    .trim();
  const fields: RecordField[] = [];
  marks.forEach((m, i) => {
    const from = m.index + m[0].length;
    const to = marks[i + 1]?.index ?? body.length;
    const label = m.groups!.label!;
    const value = body.slice(from, to).replace(/\s+/g, ' ').trim();
    if (value !== '' && !HIDDEN_LABELS.has(label)) {
      fields.push({ label, value });
    }
  });
  return { name, fields: withBookFields(fields, body) };
}

// The book block of a double-escaped citation has no colons, so it reads as one
// "Kirja" value ("MaaFinlandKirjaRippikirja, 1770 - 1775 Piirikunta…"). This
// function splits it with the reader of the scan mapping, which accepts missing
// colons.
function withBookFields(fields: RecordField[], body: string) {
  const glued = fields.some(
    (f) => f.label === 'Kirja' && /Hallintoalue|Piirikunta/.test(f.value)
  );
  if (!glued) return fields;
  const book = ['Kirja', 'Maatila', 'Hallintoalue', 'Sivu', 'Kylä'].flatMap(
    (label) => {
      const value = field(body, label);
      return value === null ? [] : [{ label, value }];
    }
  );
  return [...fields.filter((f) => f.label !== 'Kirja'), ...book];
}

const DATE_RE = /^\s*(?<d>(?:(?:\d{1,2}\.\s*)?\p{L}+\s+)?\d{4})?\s*/u;

function member(relation: string, name: string, born: string) {
  return {
    relation: relation === '' ? null : relation,
    name,
    born: born === '' ? null : born
  };
}

// Reads "Relation; Name; Birth" rows. HTML citations break the rows with <br>.
function readRows(body: string) {
  const rows: HouseholdMember[] = [];
  for (const line of body.split(/<br\s*\/?>/i)) {
    const [rel, name, born] = stripTags(line)
      .split(';')
      .map((x) => x.trim());
    if (name !== undefined && name !== '') {
      rows.push(member(rel ?? '', name, born ?? ''));
    }
  }
  return rows;
}

// Plain citations put the rows together with no break ("…; 1749Vaimo; …"). Thus
// the function cuts the birth date of a row from the start of the relation of
// the next row. With the suggestions column, the last cell of a row holds the
// suggestion and the relation of the next row. The function keeps only the
// relation.
function readGluedRows(body: string, alt: boolean) {
  const rows: HouseholdMember[] = [];
  const cells = stripTags(body).replace(/\n/g, '').split(';');
  let relation = cells[0]!.trim();
  for (let i = 1; i < cells.length; i += alt ? 3 : 2) {
    const name = cells[i]!.trim();
    const after = cells[i + 1] ?? '';
    const date = DATE_RE.exec(after)!;
    if (name !== '') rows.push(member(relation, name, date.groups!.d ?? ''));
    relation = alt
      ? (cells[i + 2] ?? '').trim()
      : after.slice(date[0].length).trim();
  }
  return rows;
}

function readHousehold(html: string) {
  const head = HOUSEHOLD_HEAD.exec(html);
  if (head === null) return [];
  const body = html.slice(head.index + head[0].length);
  return /<br/i.test(body)
    ? readRows(body)
    : readGluedRows(body, head.groups?.alt !== undefined);
}

export function readRecord(raw: string): RecordView {
  const html = decodeFully(raw);
  return { ...readFields(stripTags(html)), household: readHousehold(html) };
}
