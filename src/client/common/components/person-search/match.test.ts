import { expect, test } from 'bun:test';

import type { PersonRow } from '@/shared/types';

import { alikePersons, matchPersons } from './match';

function person(id: number, given: string, surname: string): PersonRow {
  return {
    id,
    given,
    surname,
    sex: null,
    birth_year: null,
    death_year: null,
    birth_date: null,
    death_date: null,
    died: false,
    photo_path: null,
    crop: null
  };
}

const PERSONS = [
  person(1, 'Matti', 'Esimerkki'),
  person(2, 'Matti Juhonpoika', 'Malli'),
  person(3, 'Liisa', 'Esimerkki')
];

test('matches the name holding the query, case aside, up to the most asked', () => {
  expect(matchPersons(PERSONS, 'matti', 5).map((p) => p.id)).toEqual([1, 2]);
  expect(matchPersons(PERSONS, ' Matti Esim ', 5).map((p) => p.id)).toEqual([
    1
  ]);
  expect(matchPersons(PERSONS, 'esimerkki', 1).map((p) => p.id)).toEqual([1]);
  expect(matchPersons(PERSONS, 'm', 5)).toEqual([]);
});

test('finds a name by some of its words, in any order', () => {
  const persons = [
    person(1, 'Toivo Hermanni', 'Virtanen'),
    person(2, 'Toivo Armas', 'Manninen'),
    person(3, 'Armas', 'Manninen')
  ];
  function ids(query: string, max = 5) {
    return matchPersons(persons, query, max).map((p) => p.id);
  }
  // Manninen starts with the typed word. Hermanni only holds it.
  expect(ids('Toivo Mann')).toEqual([2, 1]);
  expect(ids('Toivo Mann', 1)).toEqual([2]);
  expect(ids('manninen toivo')).toEqual([2]);
  expect(ids('toivo  nen')).toEqual([1, 2]);
  expect(ids('Toivo Malli')).toEqual([]);
});

test('a name alike starts a word of theirs with each word typed', () => {
  expect(alikePersons(PERSONS, 'Matti', 5).map((p) => p.id)).toEqual([1, 2]);
  expect(alikePersons(PERSONS, 'juho mall', 5).map((p) => p.id)).toEqual([2]);
  expect(alikePersons(PERSONS, 'atti', 5)).toEqual([]);
  expect(alikePersons(PERSONS, ' e ', 5)).toEqual([]);
});
