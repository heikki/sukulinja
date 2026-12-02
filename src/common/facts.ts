// The kinds of Fact by GEDCOM tag, with their names in the app. The module also
// gives the kinds that the app offers to add, and the words for a Fact.

import { gedcomDate } from './dates';

const FACT_LABELS: Record<string, string> = {
  BIRT: 'Birth',
  CHR: 'Christening',
  BAPM: 'Baptism',
  DEAT: 'Death',
  BURI: 'Burial',
  CREM: 'Cremation',
  ADOP: 'Adoption',
  CONF: 'Confirmation',
  ORDN: 'Ordination',
  EVEN: 'Event',
  OCCU: 'Occupation',
  RESI: 'Residence',
  EDUC: 'Education',
  NATI: 'Nationality',
  IMMI: 'Immigration',
  EMIG: 'Emigration',
  NATU: 'Naturalization',
  GRAD: 'Graduation',
  RETI: 'Retirement',
  CENS: 'Census',
  BARM: 'Bar mitzvah',
  BASM: 'Bat mitzvah',
  BLES: 'Blessing',
  CHRA: 'Adult christening',
  FCOM: 'First communion',
  PROB: 'Probate',
  WILL: 'Will',
  CAST: 'Caste',
  DSCR: 'Description',
  IDNO: 'Identity number',
  NCHI: 'Number of children',
  NMR: 'Number of marriages',
  PROP: 'Property',
  RELI: 'Religion',
  SSN: 'Social security number',
  TITL: 'Title',
  FACT: 'Fact',
  MARR: 'Marriage',
  DIV: 'Divorce',
  ENGA: 'Engagement',
  ANUL: 'Annulment',
  MARB: 'Marriage banns',
  MARC: 'Marriage contract',
  MARL: 'Marriage licence',
  MARS: 'Marriage settlement',
  DIVF: 'Divorce filing'
};

// The name of a kind, or its tag when the app has no name for it.
export function factKindLabel(tag: string) {
  return FACT_LABELS[tag] ?? tag;
}

// The kinds that a person can add, in the order of the offer. The kinds of a
// person come first, then the kinds of a family.
const PERSON_ADDABLE = 'BIRT CHR DEAT BURI RESI OCCU CENS EMIG IMMI EVEN';
const FAMILY_ADDABLE = 'MARR DIV';

export const ADDABLE_FACTS: ReadonlyArray<{ tag: string; family: boolean }> = [
  ...PERSON_ADDABLE.split(' ').map((tag) => ({ tag, family: false })),
  ...FAMILY_ADDABLE.split(' ').map((tag) => ({ tag, family: true }))
];

// A person has at most one Fact of these kinds, because a person is born,
// christened, dies and is buried once. The app does not add a second one. It
// changes the one that exists. If two exist already, for example from an
// import, both stay.
const ONCE_ONLY = new Set(['BIRT', 'CHR', 'DEAT', 'BURI']);

export function onceOnly(tag: string) {
  return ONCE_ONLY.has(tag);
}

// The kinds that the person can add, from the Facts that the person has. A kind
// from ONCE_ONLY is not in the list when the person has one already.
export function addableTo(own: ReadonlyArray<{ tag: string }>) {
  return ADDABLE_FACTS.filter(
    (k) => !onceOnly(k.tag) || !own.some((f) => f.tag === k.tag)
  );
}

// The attribute kinds. The value of an attribute is its content, for example
// the title of an occupation. The value of an event is only the GEDCOM flag "it
// happened".
const ATTRIBUTES = new Set([
  'CAST',
  'DSCR',
  'EDUC',
  'IDNO',
  'NATI',
  'NCHI',
  'NMR',
  'OCCU',
  'PROP',
  'RELI',
  'SSN',
  'TITL',
  'FACT'
]);

export function hasValue(tag: string) {
  return ATTRIBUTES.has(tag);
}

// The kinds that give their meaning in their type, for example "Muutto" for an
// Event.
export function hasType(tag: string) {
  return tag === 'EVEN' || tag === 'FACT';
}

// A Fact in words: the read date, then the type, the place, the address and the
// value, as recorded. The result is null when the Fact only says that the event
// happened. The value "Y" is not text. It is the GEDCOM flag that the event
// happened ("DEAT Y").
export function factWords(fact: {
  date: string | null;
  type?: string | null;
  place: string | null;
  address: string | null;
  value: string | null;
}) {
  const date = fact.date === null ? null : gedcomDate(fact.date);
  const value = fact.value === 'Y' ? null : fact.value;
  const parts = [date, fact.type ?? null, fact.place, fact.address, value];
  const said = parts.filter((x) => x !== null && x !== '');
  return said.length === 0 ? null : said.join(' · ');
}

// A place as the app shows it. A place in Finland has no "Suomi", because the
// app is for Finnish trees. A place in another country keeps its country.
export function placeShown(place: string | null) {
  return place?.replace(/,\s*(?:suomi|finland)\s*$/i, '') ?? null;
}

// True when the app reads two places as the same place. The function ignores
// case, spaces, the encoding of a letter such as "å", and the country of a
// Finnish place. Thus "Tuorila, Wäisälä, Pieksämäki, Suomi" is the same as
// "Tuorila,Wäisälä, Pieksämäki".
export function samePlace(a: string | null, b: string | null) {
  if (a === null || b === null) return a === b;
  return placeKey(a) === placeKey(b);
}

function placeKey(place: string) {
  return (placeShown(place.normalize('NFC')) ?? '')
    .split(',')
    .map((p) => p.trim().replaceAll(/\s+/g, ' ').toLowerCase())
    .join(',');
}

// A Fact in words as the app shows it: factWords with the place from
// placeShown. The Facts list of the person panel and the lines of the Entry
// pane both use it. Thus they show a Fact in the same words.
export function factShown(fact: Parameters<typeof factWords>[0]) {
  return factWords({ ...fact, place: placeShown(fact.place) });
}
