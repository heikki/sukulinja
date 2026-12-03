import { expect, test } from 'bun:test';

import type { FamilyRow, PersonRow } from '@/shared/types';

import { roleChoice } from './role-choices';

function person(id: number, sex: string): PersonRow {
  return {
    id,
    given: `P${id}`,
    surname: 'Esimerkki',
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

// Matti (1) is the child of Juho (2) and Liisa (3). Anna (4) has no parents in
// the tree.
const BORN: FamilyRow = { id: 1, husband_id: 2, wife_id: 3, child_ids: [1] };
const IX = {
  persons: new Map(
    [1, 2, 3, 4].map((id) => [id, person(id, id === 1 || id === 2 ? 'M' : 'F')])
  ),
  parentFamByPerson: new Map([[1, BORN]]),
  spouseFamsByPerson: new Map([
    [2, [BORN]],
    [3, [BORN]]
  ])
};
const NONE = new Set<number>();

test('a Role is picked by its label, or as Person in a Book with none', () => {
  expect(roleChoice({ event: 'CHR', people: [] }, 'FATH', IX, NONE).label).toBe(
    'Father'
  );
  expect(roleChoice({ event: 'RESI', people: [] }, null, IX, NONE).label).toBe(
    'Person'
  );
});

test("a baptism's parents are the child's in the tree, its child theirs", () => {
  const child = { personId: 1, role: 'CHIL' };
  expect(
    roleChoice({ event: 'CHR', people: [child] }, 'FATH', IX, NONE)
  ).toEqual({
    label: 'Father',
    people: [2],
    newOne: { label: 'father', sex: 'M' }
  });
  // With no parent in the tree, only a new parent is possible.
  expect(
    roleChoice(
      { event: 'CHR', people: [{ personId: 4, role: 'CHIL' }] },
      'MOTH',
      IX,
      NONE
    )
  ).toMatchObject({ people: [], newOne: { label: 'mother', sex: 'F' } });
  const parents = [
    { personId: 2, role: 'FATH' },
    { personId: 3, role: 'MOTH' }
  ];
  expect(
    roleChoice({ event: 'CHR', people: parents }, 'CHIL', IX, NONE)
  ).toMatchObject({ people: [1], newOne: { label: 'child', sex: null } });
  // A person who cannot be named is not a choice.
  expect(
    roleChoice({ event: 'CHR', people: parents }, 'CHIL', IX, new Set([1]))
      .people
  ).toEqual([]);
});

test('with nobody it depends on, or in another Book, any person is possible', () => {
  const child = { personId: 1, role: 'CHIL' };
  expect(
    roleChoice({ event: 'CHR', people: [] }, 'FATH', IX, NONE)
  ).toMatchObject({ people: null, newOne: { label: 'father' } });
  expect(
    roleChoice({ event: 'RESI', people: [child] }, null, IX, NONE)
  ).toEqual({ label: 'Person', people: null, newOne: null });
  expect(
    roleChoice({ event: 'MARR', people: [] }, 'WIFE', IX, NONE)
  ).toMatchObject({ people: null, newOne: { label: 'bride', sex: 'F' } });
});
