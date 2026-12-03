import { describe, expect, test } from 'bun:test';

import { CROSS } from '@/client/common/data/person-labels';

import { lifeText } from './life';

function yearOf(date: string | null) {
  return date === null ? null : Number(/\d{4}/.exec(date)?.[0]);
}

function person(
  id: number,
  sex: string | null,
  birth: string | null = null,
  death: string | null = null
) {
  return {
    id,
    given: `P${id}`,
    surname: null,
    sex,
    birth_year: yearOf(birth),
    death_year: yearOf(death),
    birth_date: birth,
    death_date: death,
    died: death !== null,
    photo_path: null,
    crop: null
  };
}

describe('lifeText', () => {
  test('writes birth and death as precisely as recorded', () => {
    expect(lifeText(person(1, 'M', '12 MAR 1894', '1965'))).toBe(
      '12.3.1894 – 1965'
    );
    expect(lifeText(person(1, 'M', '12 MAR 1894'))).toBe('12.3.1894');
    expect(lifeText(person(1, 'M', null, 'ABT 1965'))).toBe('– n. 1965');
    expect(lifeText(person(1, 'M'))).toBe('');
  });

  test('writes a death without a date as a cross', () => {
    const died = { ...person(1, 'M', '12 MAR 1894'), died: true };
    expect(lifeText(died)).toBe(`12.3.1894 – ${CROSS}`);
  });

  test('writes a death with neither date as "Deceased"', () => {
    expect(lifeText({ ...person(1, 'M'), died: true })).toBe('Deceased');
  });
});
