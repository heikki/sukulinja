import { expect, test } from 'bun:test';

import type { FamilyRow, PersonRow } from '@/common/types';

import { pickFor, rolePickLabel } from './role-pick';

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
const BAPTISMS = 'CHR';
const RIPPI = 'RESI';

test('a Role is picked by its label, or as Person in a Book with none', () => {
  expect(rolePickLabel(BAPTISMS, 'FATH')).toBe('Father');
  expect(rolePickLabel(RIPPI, null)).toBe('Person');
});

test("a baptism's parents are the child's in the tree, its child theirs; no search", () => {
  const child = { personId: 1, role: 'CHIL' };
  function ids(p: ReturnType<typeof pickFor>) {
    return p.choices.map((c) => c.personId);
  }
  const father = pickFor(
    { event: BAPTISMS, role: 'FATH', named: [child] },
    IX,
    1,
    new Set()
  );
  expect(ids(father)).toEqual([2]);
  expect(father).toMatchObject({
    newOne: { label: 'father', sex: 'M' },
    search: false
  });
  // With no parent in the tree, only a new parent is possible.
  expect(
    pickFor(
      {
        event: BAPTISMS,
        role: 'MOTH',
        named: [{ personId: 4, role: 'CHIL' }]
      },
      IX,
      4,
      new Set()
    )
  ).toMatchObject({ choices: [], newOne: { label: 'mother', sex: 'F' } });
  const ofParents = pickFor(
    {
      event: BAPTISMS,
      role: 'CHIL',
      named: [
        { personId: 2, role: 'FATH' },
        { personId: 3, role: 'MOTH' }
      ]
    },
    IX,
    2,
    new Set()
  );
  expect(ids(ofParents)).toEqual([1]);
  expect(ofParents).toMatchObject({ newOne: { label: 'child', sex: null } });
  // With no person yet, or in another Book, any person is possible.
  expect(
    pickFor({ event: BAPTISMS, role: 'FATH', named: [] }, IX, 1, new Set())
  ).toMatchObject({ search: true, newOne: { label: 'father' } });
  expect(
    pickFor({ event: RIPPI, role: null, named: [child] }, IX, 1, new Set())
  ).toMatchObject({ search: true, newOne: null });
  expect(
    pickFor({ event: 'MARR', role: 'WIFE', named: [] }, IX, 1, new Set())
  ).toMatchObject({ search: true, newOne: { label: 'bride', sex: 'F' } });
});
