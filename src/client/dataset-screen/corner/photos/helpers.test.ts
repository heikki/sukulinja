import { expect, test } from 'bun:test';

import { chosenLine, peopleLine, photosSummary } from './helpers';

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
