import { expect, test } from 'bun:test';

import type { PhotoRow } from '@/shared/types';

import { chosenLine, originForNew, peopleLine, photosSummary } from './helpers';

test('says how many people are on a Photo', () => {
  expect(peopleLine(0)).toBeNull();
  expect(peopleLine(1)).toBe('1 person');
  expect(peopleLine(3)).toBe('3 people');
});

test('counts the shown Photos and those with no one', () => {
  const one = { people: [1] };
  const none = { people: [] };
  expect(photosSummary([one])).toBe('1 photo');
  expect(photosSummary([one, none, none])).toBe('3 photos · 2 with no one');
});

test('says how many Photos are chosen', () => {
  expect(chosenLine(0)).toBe('Choose photos');
  expect(chosenLine(1)).toBe('1 photo chosen');
  expect(chosenLine(4)).toBe('4 photos chosen');
});

test('new Photos start with the Origin of the filter, else the last one', () => {
  function photo(id: number, origin: string | null): PhotoRow {
    return {
      id,
      path: `${id}.jpg`,
      people: [],
      origin,
      title: null,
      description: null,
      date: null,
      place: null
    };
  }
  // The Photos are in the order of the Timeline, not of their add.
  const all = [photo(3, 'Sedän kuvat'), photo(4, null), photo(1, 'Albumi')];
  expect(originForNew(all, { all: true })).toBe('Sedän kuvat');
  expect(originForNew(all, { origin: 'Albumi' })).toBe('Albumi');
  expect(originForNew(all, { origin: null })).toBe('');
  expect(originForNew([photo(1, null)], { all: true })).toBe('');
  expect(originForNew(null, { all: true })).toBe('');
});
