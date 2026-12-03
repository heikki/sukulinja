// Tests the reads of the people and the families. An older read that answers
// late must not put back old data.

import { expect, test } from 'bun:test';

import { memoryDatasetApi } from '@/client/common/data/dataset-api/memory';
import type { PersonRow } from '@/shared/types';

import { openTree } from './tree';

function row(id: number): PersonRow {
  return {
    id,
    given: `P${id}`,
    surname: null,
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

// A couple, 1 and 2, and their child 3. Person 4 is in no family.
function dataset() {
  return memoryDatasetApi({
    persons: [1, 2, 3, 4].map(row),
    families: [{ id: 1, husband_id: 1, wife_id: 2, child_ids: [3] }],
    details: {}
  });
}

test('the first read gives the persons and the families of each person', async () => {
  const tree = openTree(dataset());
  expect(tree.people.get().persons.size).toBe(0);
  await tree.read();
  expect(tree.people.get().persons.size).toBe(4);
  expect(tree.people.get().parentFamByPerson.get(3)?.id).toBe(1);
  expect(tree.people.get().spouseFamsByPerson.get(2)?.[0]?.id).toBe(1);
});

test("an older read of the people that answers late doesn't put them back", async () => {
  const api = dataset();
  const tree = openTree(api);
  await tree.read();
  // The first read waits, and then answers with the old people.
  const before = [1, 2, 3, 4].map(row);
  const held = Promise.withResolvers<undefined>();
  api.persons = async () => {
    await held.promise;
    return before;
  };
  const old = tree.readPersons();
  // A newer read answers first, with a renamed person.
  api.persons = async () =>
    await Promise.resolve([
      { ...row(1), given: 'Renamed' },
      ...before.slice(1)
    ]);
  await tree.read();
  held.resolve(undefined);
  await old;
  expect(tree.people.get().persons.get(1)?.given).toBe('Renamed');
});

test("a newer read of the persons alone doesn't drop the families an older read brings", async () => {
  const api = dataset();
  const tree = openTree(api);
  await tree.read();
  // The read of the families has 4 as the spouse of 3, and it waits.
  const held = Promise.withResolvers<undefined>();
  api.families = async () => {
    await held.promise;
    return [
      { id: 1, husband_id: 1, wife_id: 2, child_ids: [3] },
      { id: 2, husband_id: 3, wife_id: 4, child_ids: [] }
    ];
  };
  const relinked = tree.read();
  await tree.readPersons();
  held.resolve(undefined);
  await relinked;
  expect(tree.people.get().spouseFamsByPerson.get(4)?.[0]?.id).toBe(2);
});
