import { expect, test } from 'bun:test';

import type { FamilyRow, PersonRow } from '@/common/types';

import {
  parentRows,
  placingPeople,
  startingPeople,
  withChild,
  withEvent
} from './entry-people';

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
const MARRIAGES = 'MARR';
const RIPPI = 'RESI';

test('a new baptism names the Selected person its child and their parents', () => {
  expect(startingPeople(BAPTISMS, 1, IX, new Set())).toEqual([
    { personId: 1, role: 'CHIL' },
    { personId: 2, role: 'FATH' },
    { personId: 3, role: 'MOTH' }
  ]);
  // People that already cite the Image are left out. With no parents, no parent
  // is named.
  expect(startingPeople(BAPTISMS, 1, IX, new Set([2]))).toEqual([
    { personId: 1, role: 'CHIL' },
    { personId: 3, role: 'MOTH' }
  ]);
  expect(startingPeople(BAPTISMS, 4, IX, new Set())).toEqual([
    { personId: 4, role: 'CHIL' }
  ]);
  expect(startingPeople(BAPTISMS, null, IX, new Set())).toEqual([]);
});

test('a new marriage names them groom or bride, another Book with no Role', () => {
  expect(startingPeople(MARRIAGES, 1, IX, new Set())).toEqual([
    { personId: 1, role: 'HUSB' }
  ]);
  expect(startingPeople(MARRIAGES, 4, IX, new Set())).toEqual([
    { personId: 4, role: 'WIFE' }
  ]);
  expect(startingPeople(RIPPI, 1, IX, new Set())).toEqual([
    { personId: 1, role: null }
  ]);
});

test('choosing another kind of entry keeps whom it fits, in their Role', () => {
  // The person of a household line becomes the child of a baptism, with their
  // parents.
  expect(withEvent([{ personId: 1, role: null }], 'CHR', IX)).toEqual([
    { personId: 1, role: 'CHIL' },
    { personId: 2, role: 'FATH' },
    { personId: 3, role: 'MOTH' }
  ]);
  // In a marriage, the person becomes groom or bride by their sex.
  expect(withEvent([{ personId: 4, role: null }], 'MARR', IX)).toEqual([
    { personId: 4, role: 'WIFE' }
  ]);
  // A burial or a household line has no Roles.
  expect(
    withEvent(
      [
        { personId: 1, role: 'CHIL' },
        { personId: 2, role: 'FATH' }
      ],
      'BURI',
      IX
    )
  ).toEqual([
    { personId: 1, role: null },
    { personId: 2, role: null }
  ]);
  // A Role that the new kind does not have goes. A Role that it has stays.
  expect(
    withEvent(
      [
        { personId: 2, role: 'FATH' },
        { personId: 3, role: 'WIFE' }
      ],
      'MARR',
      IX
    )
  ).toEqual([
    { personId: 2, role: 'HUSB' },
    { personId: 3, role: 'WIFE' }
  ]);
});

test("a baptism's parents rows are the child's in the tree, and a new child brings theirs", () => {
  const named = [
    { personId: 1, role: 'CHIL' },
    { personId: 3, role: 'MOTH' }
  ];
  expect(parentRows(named, IX)).toEqual([
    { role: 'FATH', personId: 2, named: false },
    { role: 'MOTH', personId: 3, named: true }
  ]);
  expect(parentRows([{ personId: 4, role: 'CHIL' }], IX)).toEqual([
    { role: 'FATH', personId: null, named: false },
    { role: 'MOTH', personId: null, named: false }
  ]);
  expect(withChild(named, 4, IX)).toEqual([{ personId: 4, role: 'CHIL' }]);
  expect(withChild([], 1, IX)).toEqual([
    { personId: 1, role: 'CHIL' },
    { personId: 2, role: 'FATH' },
    { personId: 3, role: 'MOTH' }
  ]);
});

test("a placed reference names everyone citing its record, the tree's child and parents in a baptism", () => {
  expect(placingPeople(BAPTISMS, [3, 1, 4], IX, new Set())).toEqual([
    { personId: 1, role: 'CHIL' },
    { personId: 3, role: 'MOTH' },
    { personId: 4, role: null }
  ]);
  // The child alone brings their parents, but not a parent that cites the
  // Image.
  expect(placingPeople(BAPTISMS, [1], IX, new Set([2]))).toEqual([
    { personId: 1, role: 'CHIL' },
    { personId: 3, role: 'MOTH' }
  ]);
  expect(placingPeople(MARRIAGES, [2, 3], IX, new Set())).toEqual([
    { personId: 2, role: 'HUSB' },
    { personId: 3, role: 'WIFE' }
  ]);
  expect(placingPeople(null, [2, 3], IX, new Set())).toEqual([
    { personId: 2, role: null },
    { personId: 3, role: null }
  ]);
});

test('a grandparent citing a baptism leaves the child its child', () => {
  // Liisa (3) is the child of Anna (4).
  const parents: FamilyRow = {
    id: 2,
    husband_id: null,
    wife_id: 4,
    child_ids: [3]
  };
  const ix = {
    ...IX,
    parentFamByPerson: new Map([...IX.parentFamByPerson, [3, parents]])
  };
  expect(placingPeople(BAPTISMS, [3, 4, 1], ix, new Set())).toEqual([
    { personId: 1, role: 'CHIL' },
    { personId: 3, role: 'MOTH' },
    { personId: 4, role: null }
  ]);
});
