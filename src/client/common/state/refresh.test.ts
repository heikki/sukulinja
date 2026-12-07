// Tests the reads after a write: the operation names the changed data, and the
// app state reads that data again before the write gives its answer.

import { expect, test } from 'bun:test';

import { ApiError } from '@/client/common/data/dataset-api';
import { memoryDatasetApi } from '@/client/common/data/dataset-api/memory';
import type { Shown } from '@/shared/operations';
import { answers, writes } from '@/shared/operations/operation';
import type { PersonDetails, PersonRow } from '@/shared/types';

import { openAppState } from '.';
import { rereading } from './refresh';

const TABLE = {
  look: answers<object, string>('Looking', '{}', () => ({})),
  save: writes<object, string>('Saving', '{}', () => ({}), ['cards', 'person'])
};

function client(fails = false) {
  const told: string[] = [];
  const api = {
    look: async () => await Promise.resolve('looked'),
    async save() {
      told.push('save');
      if (fails) throw new ApiError('Refused.');
      return await Promise.resolve('saved');
    },
    url: () => 'not an operation'
  };
  return { api, told };
}

test('a write waits for the read of the data that it names', async () => {
  const { api, told } = client();
  const wrapped = rereading(api, TABLE, async (shown) => {
    await Promise.resolve();
    told.push(`read ${[...shown].join(' ')}`);
  });
  expect(await wrapped.save()).toBe('saved');
  expect(told).toEqual(['save', 'read cards person']);
});

test('a read, and a call that is not an operation, read nothing again', async () => {
  const { api, told } = client();
  const wrapped = rereading(api, TABLE, async () => {
    told.push('read');
    await Promise.resolve();
  });
  expect(await wrapped.look()).toBe('looked');
  expect(wrapped.url()).toBe('not an operation');
  expect(told).toEqual([]);
});

test('a refused write reads nothing again', async () => {
  const { api, told } = client(true);
  const wrapped = rereading(api, TABLE, async () => {
    told.push('read');
    await Promise.resolve();
  });
  expect(await wrapped.save().catch((err: unknown) => err)).toBeInstanceOf(
    ApiError
  );
  expect(told).toEqual(['save']);
});

test('a failed read keeps the answer of the write', async () => {
  const { api } = client();
  const wrapped = rereading(api, TABLE, async (_: ReadonlySet<Shown>) => {
    await Promise.resolve();
    throw new ApiError('The app is not responding.');
  });
  expect(await wrapped.save()).toBe('saved');
});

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

function details(id: number): PersonDetails {
  return {
    id,
    name: null,
    sex: null,
    facts: [],
    marriages: [],
    notes: [],
    citations: [],
    photos: []
  };
}

// The app state with person 1 selected, and the Photos and the Reminders
// shown once.
async function opened() {
  const api = memoryDatasetApi({
    persons: [row(1), row(2)],
    families: [{ id: 1, husband_id: 1, wife_id: 2, child_ids: [] }],
    details: { 1: details(1), 2: details(2) },
    photos: {},
    reminders: [],
    applied: [{ outcomes: [{ id: 1, refused: null }], backup: null }]
  });
  const state = openAppState(api);
  await state.selected.select(1);
  state.photos.load();
  state.reminders.load();
  await Bun.sleep(0);
  api.calls.length = 0;
  return { api, state };
}

function readsOf(api: { calls: Array<{ name: string }> }) {
  return api.calls
    .map((c) => c.name)
    .slice(1)
    .toSorted();
}

// A birth date can move the person among their siblings.
test('a Fact reads the tree and the Selected person again', async () => {
  const { api, state } = await opened();
  const fact = { tag: 'BIRT', familyId: null, date: '1761', place: '' };
  await state.facts.add({ ...fact, address: '', value: '', type: '' });
  expect(api.calls[0]?.name).toBe('addFact');
  expect(readsOf(api)).toEqual([
    'families',
    'person',
    'personLinks',
    'persons'
  ]);
});

test('a move reads the tree and the Selected person again', async () => {
  const { api, state } = await opened();
  await state.personEdits.move(2, 1, { personId: 1 });
  expect(api.calls[0]?.name).toBe('move');
  expect(readsOf(api)).toEqual([
    'families',
    'person',
    'personLinks',
    'persons'
  ]);
});

test('a Tag also reads the Photos again', async () => {
  const { api, state } = await opened();
  await state.api.untag({ photoId: 1, personId: 1 });
  await Bun.sleep(0);
  expect(readsOf(api)).toEqual([
    'origins',
    'person',
    'personLinks',
    'persons',
    'photos'
  ]);
});

// A sync through the assistant can bring new Photos and Origins.
test('an applied Proposal also reads the Photos and the Reminders again', async () => {
  const { api, state } = await opened();
  await state.api.applyProposal({ conversation: 'c', items: [1] });
  await Bun.sleep(0);
  expect(readsOf(api)).toEqual([
    'families',
    'origins',
    'person',
    'personLinks',
    'persons',
    'photos',
    'reminders'
  ]);
});

// A sync can remove people and Photos, and their Reminders go with them.
test('a sync reads the Photos and the Reminders again', async () => {
  const { api, state } = await opened();
  await state.api.syncFrom({ dataset: 'other', parts: ['photos'] });
  await Bun.sleep(0);
  expect(readsOf(api)).toEqual([
    'families',
    'origins',
    'person',
    'personLinks',
    'persons',
    'photos',
    'reminders'
  ]);
});

// The chart reads the tree itself after it moves away from the person.
test('a delete of a person reads the Photos and the Reminders again', async () => {
  const { api, state } = await opened();
  await state.api.deletePerson({ personId: 2 });
  await Bun.sleep(0);
  expect(readsOf(api)).toEqual(['origins', 'photos', 'reminders']);
});

test('the count of writes that are not done goes up and down', async () => {
  const counts: number[] = [];
  const { api } = client();
  const wrapped = rereading(
    api,
    TABLE,
    async () => {
      await Promise.resolve();
    },
    (count) => {
      counts.push(count);
    }
  );
  await Promise.all([wrapped.save(), wrapped.save()]);
  await wrapped.look();
  expect(counts).toEqual([1, 2, 1, 0]);
});

test('a refused write also ends its count', async () => {
  const counts: number[] = [];
  const { api } = client(true);
  const wrapped = rereading(
    api,
    TABLE,
    async () => {
      await Promise.resolve();
    },
    (count) => {
      counts.push(count);
    }
  );
  expect(await wrapped.save().catch((err: unknown) => err)).toBeInstanceOf(
    ApiError
  );
  expect(counts).toEqual([1, 0]);
});
