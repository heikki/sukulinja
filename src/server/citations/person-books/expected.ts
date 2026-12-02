// The Expected entries of a person: the kinds of church book that should hold
// them, and the years. The module reads only the Facts. `fits.ts` finds the
// Books.

import { dateSpan } from '@/common/dates';
import type { ExpectedEntry, FactRow, Years } from '@/common/types';

// The years that a child is in the lastenkirjat: until confirmation, at about
// 15.
const CHILDHOOD_YEARS = 15;

const BIRTH = ['BIRT'];
const BAPTISM = ['CHR', 'BAPM'];
const DEATH = ['DEAT'];
const BURIAL = ['BURI', 'CREM'];

// The year of a day number from dateSpan. The result is null for an open end.
function yearOfDay(day: number) {
  return Number.isFinite(day) ? Math.floor(day / 10000) : null;
}

// The possible years of a GEDCOM date. A date with one bound ("BEF 1761") gives
// the year of that bound. The result is null when the date cannot be read.
export function yearsOf(date: string | null): Years | null {
  const span = date === null ? null : dateSpan(date);
  if (span === null) return null;
  const first = yearOfDay(span[0]);
  const last = yearOfDay(span[1]);
  const from = first ?? last;
  const to = last ?? first;
  return from === null || to === null ? null : { from, to };
}

interface Dated {
  fact: FactRow;
  years: Years;
}

function dated(facts: FactRow[]): Dated[] {
  return facts.flatMap((fact) => {
    const years = yearsOf(fact.date);
    return years === null ? [] : [{ fact, years }];
  });
}

// The first dated Fact of the tags, in their order.
function firstOf(all: Dated[], ...tags: string[][]) {
  for (const group of tags) {
    const found = all.find((d) => group.includes(d.fact.tag));
    if (found !== undefined) return found;
  }
  return null;
}

// The places as written, each one time. The places of `first` come first.
function placesOf(first: FactRow[], rest: FactRow[] = []) {
  const all = [...first, ...rest].flatMap((f) =>
    f.place === null || f.place.trim() === '' ? [] : [f.place.trim()]
  );
  return [...new Set(all)];
}

function overlaps(a: Years, b: Years) {
  return a.from <= b.to && b.from <= a.to;
}

// The places where the person lived in the years: the residences in that time.
function residencesIn(all: Dated[], years: Years) {
  return all
    .filter((d) => d.fact.tag === 'RESI' && overlaps(d.years, years))
    .map((d) => d.fact);
}

function baptism(all: Dated[], birth: Dated | null): ExpectedEntry[] {
  const own = firstOf(all, BAPTISM) ?? birth;
  if (own === null) return [];
  const facts = [own.fact, ...(birth === null ? [] : [birth.fact])];
  return [
    {
      kind: 'kastetut',
      of: 'birth',
      years: own.years,
      estimated: false,
      places: placesOf(facts)
    }
  ];
}

function childhood(all: Dated[], birth: Dated | null): ExpectedEntry[] {
  if (birth === null) return [];
  const years = {
    from: birth.years.from,
    to: birth.years.to + CHILDHOOD_YEARS
  };
  return [
    {
      kind: 'lasten',
      of: 'childhood',
      years,
      estimated: false,
      places: placesOf([birth.fact], residencesIn(all, years))
    }
  ];
}

// The years from birth to death. When one is missing, the span goes to the
// furthest year of any Fact. The span is wide so that no book is missed. It
// starts at birth, not at confirmation. With no death, it goes at least through
// childhood.
function life(
  all: Dated[],
  birth: Dated | null,
  death: Dated | null
): ExpectedEntry[] {
  if (all.length === 0) return [];
  const years = {
    from: birth?.years.from ?? Math.min(...all.map((d) => d.years.from)),
    to:
      death?.years.to ??
      Math.max(
        ...all.map((d) => d.years.to),
        (birth?.years.to ?? -Infinity) + CHILDHOOD_YEARS
      )
  };
  const others = all.map((d) => d.fact);
  return [
    {
      kind: 'rippi',
      of: 'life',
      years,
      estimated: birth === null || death === null,
      places: placesOf(residencesIn(all, years), others)
    }
  ];
}

function marriages(all: Dated[]): ExpectedEntry[] {
  return all
    .filter((d) => d.fact.tag === 'MARR')
    .map((d) => ({
      kind: 'vihityt' as const,
      of: 'marriage' as const,
      years: d.years,
      estimated: false,
      places: placesOf([d.fact])
    }));
}

function burial(all: Dated[]): ExpectedEntry[] {
  const own = firstOf(all, BURIAL, DEATH);
  if (own === null) return [];
  const death = firstOf(all, DEATH);
  const facts = [own.fact, ...(death === null ? [] : [death.fact])];
  return [
    {
      kind: 'haudatut',
      of: 'death',
      years: own.years,
      estimated: false,
      places: placesOf(facts)
    }
  ];
}

// The Expected entries of the person, in the order of their life: baptism,
// childhood, life, each marriage, burial. A Fact with no readable date gives no
// years.
export function expectedEntries(facts: FactRow[]): ExpectedEntry[] {
  const all = dated(facts);
  const birth = firstOf(all, BIRTH, BAPTISM);
  const death = firstOf(all, DEATH, BURIAL);
  return [
    ...baptism(all, birth),
    ...childhood(all, birth),
    ...life(all, birth, death),
    ...marriages(all),
    ...burial(all)
  ];
}
