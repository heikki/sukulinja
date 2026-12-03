import { expect, test } from 'bun:test';

import { entryOwner } from './owner';

const CHILD = { personId: 1, role: 'CHIL' };
const MOTHER = { personId: 2, role: 'MOTH' };
const GROOM = { personId: 3, role: 'HUSB' };
const BRIDE = { personId: 4, role: 'WIFE' };

test.each([
  ['a baptism: its child', 'CHR', [MOTHER, CHILD], [1]],
  ['a baptism with no child: none', 'CHR', [MOTHER], null],
  ['a marriage: its groom and bride', 'MARR', [BRIDE, GROOM], [3, 4]],
  ['a marriage with only a groom: none', 'MARR', [GROOM], null],
  ['a burial: its one person', 'BURI', [{ personId: 5, role: null }], [5]],
  [
    'a household line with two people, from before the rule: none',
    'RESI',
    [
      { personId: 5, role: null },
      { personId: 6, role: null }
    ],
    null
  ],
  ['an Entry with no kind: none', null, [CHILD], null]
] as const)('%s', (_, event, people, owner) => {
  expect(entryOwner({ event, people: [...people] })).toEqual(
    owner === null ? null : [...owner]
  );
});
