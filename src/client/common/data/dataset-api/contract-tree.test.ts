// Tests the fetch adapter against the server of the app, in-process, for the
// edits of the tree. The tests add a relative. They remove a person from a
// family, and move, delete or rename a person, or get a refusal with its
// reason. They also copy people as a new dataset, and sync from it.

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { GEDCOM } from '@test/contract-dataset';
import { servedDataset } from '@test/served-dataset';

import { memoryAstia } from '@/server/books/testing';

import { ApiError, openDatasetApi } from '.';
import type { DatasetApi } from '.';
import { askedTally } from './contract-coverage';

let served: Awaited<ReturnType<typeof servedDataset>> | null = null;
let api: DatasetApi = openDatasetApi('juva');

beforeEach(async () => {
  served = await servedDataset(GEDCOM, memoryAstia({}));
  ({ api } = served);
});

// The calls to the served datasets of this file, over all its tests.
const tally = askedTally();

afterEach(async () => {
  tally.add(served);
  await served?.close();
});

// The error of the call. The call must fail. An ApiError gives its words.
async function failure(call: Promise<unknown>) {
  return await call
    .then(() => 'succeeded')
    .catch((err: unknown) => (err instanceof ApiError ? err.message : err));
}

describe("the tree's edits", () => {
  test('a relative added to someone, or linked, in their family, and why not', async () => {
    function who(given: string, surname = 'Esimerkki') {
      return { given, surname, sex: 'M' } as const;
    }
    const brother = await api.addRelative({
      personId: 3,
      relative: {
        relation: 'sibling',
        who: who('Pekka'),
        familyId: null
      }
    });
    expect((await api.persons()).find((p) => p.id === brother)).toMatchObject({
      given: 'Pekka',
      sex: 'M'
    });
    expect(await api.families()).toEqual([
      { id: 1, husband_id: 1, wife_id: 2, child_ids: [3, brother] }
    ]);
    expect(
      await api.addRelative({
        personId: brother,
        relative: {
          relation: 'spouse',
          who: { personId: 2 },
          familyId: null
        }
      })
    ).toBe(2);
    expect(
      await failure(
        api.addRelative({
          personId: 3,
          relative: {
            relation: 'father',
            who: who('', ''),
            familyId: null
          }
        })
      )
    ).toBe('Write a name.');
    expect(
      await failure(
        api.addRelative({
          personId: 99,
          relative: {
            relation: 'child',
            who: who('X'),
            familyId: null
          }
        })
      )
    ).toBe('person not found');
    expect((await api.changes()).map((c) => c.what)).toMatchObject([
      {
        kind: 'person',
        did: 'link',
        relation: 'spouse',
        of: 'Pekka Esimerkki'
      },
      { kind: 'person', did: 'add', relation: 'sibling', of: 'Juho Esimerkki' }
    ]);
  });

  test('a person taken out of a family, unless it cuts someone off', async () => {
    expect(await failure(api.unlink({ personId: 3, familyId: 1 }))).toBe(
      'That would cut someone off from the tree.'
    );
    await api.addRelative({
      personId: 3,
      relative: {
        relation: 'spouse',
        who: { personId: 2 },
        familyId: null
      }
    });
    await api.unlink({ personId: 3, familyId: 1 });
    expect(await api.families()).toEqual([
      { id: 1, husband_id: 1, wife_id: 2, child_ids: [] },
      { id: 2, husband_id: 3, wife_id: 2, child_ids: [] }
    ]);
    expect(await failure(api.unlink({ personId: 3, familyId: 1 }))).toBe(
      'person not found'
    );
    expect((await api.changes())[0]!.what).toEqual({
      kind: 'person',
      did: 'unlink',
      relation: 'child',
      of: 'Matti Esimerkki and Maria Esimerkki'
    });
  });

  test('a person moved to another family, and why not', async () => {
    await api.move({ personId: 3, from: 1, to: { personId: 1 } });
    expect(await api.families()).toEqual([
      { id: 1, husband_id: 1, wife_id: 2, child_ids: [] },
      { id: 2, husband_id: 1, wife_id: null, child_ids: [3] }
    ]);
    expect(
      await failure(api.move({ personId: 3, from: 2, to: { personId: 3 } }))
    ).toBe("They can't be their own relative.");
    expect(
      await failure(api.move({ personId: 3, from: 1, to: { familyId: 2 } }))
    ).toBe('person not found');
    expect((await api.changes())[0]!.what).toEqual({
      kind: 'person',
      did: 'move',
      relation: 'child',
      of: 'Matti Esimerkki'
    });
  });

  test('a person deleted, unless it cuts someone off', async () => {
    expect(await failure(api.deletePerson({ personId: 99 }))).toBe(
      'person not found'
    );
    await api.deletePerson({ personId: 3 });
    expect(
      (await api.persons()).map((p) => p.id).sort((a, b) => a - b)
    ).toEqual([1, 2]);
    expect(await api.families()).toEqual([
      { id: 1, husband_id: 1, wife_id: 2, child_ids: [] }
    ]);
    await api.deletePerson({ personId: 2 });
    expect(await failure(api.deletePerson({ personId: 1 }))).toBe(
      "The last person can't be deleted."
    );
    expect((await api.changes())[0]).toMatchObject({
      on: null,
      who: 'Maria /Esimerkki/',
      what: { kind: 'person', did: 'delete' }
    });
  });

  test("a person's name and sex changed, and why not", async () => {
    await api.editPerson({
      personId: 3,
      name: { given: 'Juho', surname: 'Malli', sex: 'M' }
    });
    expect((await api.persons()).find((p) => p.id === 3)).toMatchObject({
      given: 'Juho',
      surname: 'Malli',
      sex: 'M'
    });
    expect(
      await failure(
        api.editPerson({
          personId: 3,
          name: { given: '', surname: '', sex: 'M' }
        })
      )
    ).toBe('Write a name.');
    expect(
      await failure(
        api.editPerson({
          personId: 99,
          name: { given: 'X', surname: '', sex: 'M' }
        })
      )
    ).toBe('person not found');
    expect((await api.person({ personId: 3 })).id).toBe(3);
  });

  test('people copied as a new dataset', async () => {
    const copied = await api.copyToNewDataset({
      name: 'Kopio',
      personIds: [1]
    });
    expect(copied).toMatchObject({
      slug: 'kopio',
      displayName: 'Kopio',
      personCount: 1
    });
  });

  test('a sync from another dataset, or a refusal', async () => {
    await api.copyToNewDataset({ name: 'Kopio', personIds: [1] });
    const report = await api.syncFrom({
      dataset: 'kopio',
      parts: ['people', 'photos']
    });
    expect(report).toMatchObject({ from: 'Kopio', added: [] });
    expect(report.removed).toHaveLength(2);
    expect(
      await failure(api.syncFrom({ dataset: 'none', parts: ['people'] }))
    ).toBe('No such other dataset.');
  });
});

// This test runs last, after all other tests here.
test('asks the operations the contract test counts on it for', () => {
  expect(tally.missing('contract-tree')).toEqual([]);
});
