import { expect, test } from 'bun:test';

import type { FamilyRow, PersonRow } from '@/shared/types';

import {
  addableRelations,
  childFamilies,
  relativeItems,
  spouseFamilies,
  startingSex,
  startingSurname
} from './relations';

function person(
  id: number,
  given: string,
  sex: string | null,
  surname = 'Esimerkki'
): PersonRow {
  return {
    id,
    given,
    surname,
    sex,
    birth_year: null,
    death_year: null,
    birth_date: null,
    death_date: null,
    died: false,
    photo_path: null,
    crop: null
  };
}

// Matti (1) and Liisa (2) with their son Juho (3). The second family of Matti
// has no other parent.
const PERSONS = [
  person(1, 'Matti', 'M'),
  person(2, 'Liisa', 'F', 'Keksitty'),
  person(3, 'Juho', 'M')
];
const FIRST: FamilyRow = { id: 1, husband_id: 1, wife_id: 2, child_ids: [3] };
const SECOND: FamilyRow = {
  id: 2,
  husband_id: 1,
  wife_id: null,
  child_ids: []
};

function indices(parentFams: Array<[number, FamilyRow]>) {
  return {
    persons: new Map(PERSONS.map((p) => [p.id, p])),
    parentFamByPerson: new Map(parentFams),
    spouseFamsByPerson: new Map([
      [1, [FIRST, SECOND]],
      [2, [FIRST]]
    ])
  };
}

test('offers a parent only while there is a place, and not one of a sex there is', () => {
  expect(addableRelations(1, indices([]))).toEqual([
    'father',
    'mother',
    'spouse',
    'child',
    'sibling'
  ]);
  expect(addableRelations(3, indices([[3, FIRST]]))).toEqual([
    'spouse',
    'child',
    'sibling'
  ]);
  const withFather = { ...FIRST, wife_id: null };
  expect(addableRelations(3, indices([[3, withFather]]))).toEqual([
    'mother',
    'spouse',
    'child',
    'sibling'
  ]);
});

test('names each new relative with the verb, and runs with its relation', () => {
  const picked: string[] = [];
  const items = relativeItems(3, indices([[3, FIRST]]), {
    verb: 'New',
    run: (r) => {
      picked.push(r);
    }
  });
  expect(items.map((i) => i.label)).toEqual([
    'New spouse…',
    'New child…',
    'New sibling…'
  ]);
  items[1]?.run();
  expect(picked).toEqual(['child']);
  const only = relativeItems(1, indices([]), {
    verb: 'Add',
    run: () => undefined,
    only: 'mother'
  });
  expect(only.map((i) => i.label)).toEqual(['Add mother…']);
});

test('a new parent’s sex is known, a spouse’s likely the other’s, else a man', () => {
  expect(startingSex('father', 'F')).toBe('M');
  expect(startingSex('mother', null)).toBe('F');
  expect(startingSex('spouse', 'M')).toBe('F');
  expect(startingSex('spouse', 'F')).toBe('M');
  expect(startingSex('spouse', 'U')).toBe('M');
  expect(startingSex('child', 'M')).toBe('M');
  expect(startingSex('sibling', 'F')).toBe('M');
});

test('a child’s family is asked only of someone with more than one', () => {
  expect(childFamilies(2, indices([]))).toEqual([]);
  expect(childFamilies(1, indices([]))).toEqual([
    { familyId: 1, surname: 'Esimerkki', label: 'with Liisa Keksitty' },
    { familyId: 2, surname: 'Esimerkki', label: 'with no other parent' }
  ]);
});

test('a new child or sibling starts with the surname of a known father', () => {
  const ix = indices([[3, FIRST]]);
  expect(startingSurname(2, 'child', ix, FIRST)).toBe('Esimerkki');
  expect(startingSurname(1, 'child', ix, undefined)).toBe('Esimerkki');
  expect(startingSurname(3, 'sibling', ix, undefined)).toBe('Esimerkki');
  // No father is known.
  const noFather = { ...FIRST, husband_id: null };
  expect(startingSurname(2, 'child', ix, noFather)).toBe('');
  expect(startingSurname(2, 'child', ix, undefined)).toBe('');
  expect(startingSurname(3, 'sibling', indices([]), undefined)).toBe('');
  // Only a child or a sibling gets a surname.
  expect(startingSurname(1, 'spouse', ix, FIRST)).toBe('');
  expect(startingSurname(3, 'father', ix, undefined)).toBe('');
});

test('a spouse is offered the children of a family with one parent', () => {
  const ix = {
    ...indices([]),
    spouseFamsByPerson: new Map([
      [1, [FIRST, { ...SECOND, child_ids: [3] }]],
      [2, [FIRST]]
    ])
  };
  expect(spouseFamilies(2, ix)).toEqual([]);
  expect(spouseFamilies(1, ix)).toEqual([
    { familyId: 2, surname: '', label: 'Juho Esimerkki' },
    { familyId: 'new', surname: '', label: 'No one' }
  ]);
  // A family with one parent and no children is no choice.
  expect(spouseFamilies(1, indices([]))).toEqual([]);
});

test('a long list of children names three of them', () => {
  const persons = new Map(
    [...PERSONS, person(4, 'Anna', 'F'), person(5, 'Pekka', 'M')].map((p) => [
      p.id,
      p
    ])
  );
  const family = { ...SECOND, child_ids: [3, 2, 1, 4, 5] };
  const ix = {
    ...indices([]),
    persons,
    spouseFamsByPerson: new Map([[1, [family]]])
  };
  expect(spouseFamilies(1, ix)[0]!.label).toBe(
    'Juho Esimerkki, Liisa Keksitty, Matti Esimerkki and 2 more'
  );
  // Children with no known name show as a number.
  const unknown = { ...ix, persons: new Map() };
  expect(spouseFamilies(1, unknown)[0]!.label).toBe('5 children');
});
