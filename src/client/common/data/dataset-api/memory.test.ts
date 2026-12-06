import { expect, test } from 'bun:test';

import type {
  CitationLinks,
  PersonDetails,
  PersonRow,
  VolumeCitation
} from '@/shared/types';

import { ApiError, NOT_RESPONDING } from '.';
import { memoryDatasetApi } from './memory';

const MATTI: PersonRow = {
  id: 1,
  given: 'Matti',
  surname: 'Esimerkki',
  sex: 'M',
  birth_year: null,
  death_year: null,
  birth_date: null,
  death_date: null,
  died: false,
  photo_path: null,
  crop: null
};
const DETAILS: PersonDetails = {
  id: 1,
  name: 'Matti Esimerkki',
  sex: 'M',
  facts: [],
  marriages: [],
  notes: [],
  citations: [],
  photos: []
};
const ROWS: VolumeCitation[] = [];
const UNLINKED: CitationLinks = { citationId: 7, unlinked: 'no-volume' };
const MARKED: CitationLinks = { citationId: 7, links: [] };

function dataset() {
  return memoryDatasetApi({
    persons: [MATTI],
    details: { 1: DETAILS },
    links: { 1: [UNLINKED] },
    volumes: { '201': { images: 3, citations: ROWS } },
    conversions: { 7: MARKED }
  });
}

// The error of the call. The call must fail. An ApiError gives its words.
async function failure(call: Promise<unknown>) {
  return await call
    .then(() => 'succeeded')
    .catch((err: unknown) => (err instanceof ApiError ? err.message : err));
}

test('answers what it was given, and records what was asked', async () => {
  const api = dataset();
  expect(await api.persons()).toEqual([MATTI]);
  expect(await api.families()).toEqual([]);
  expect(await api.person({ personId: 1 })).toBe(DETAILS);
  const lines = [];
  for await (const line of api.personLinks({ personId: 1 })) lines.push(line);
  expect(lines).toEqual([UNLINKED]);
  expect(
    await api.convert({
      citationId: 7,
      at: {
        volumeId: '201',
        image: 2,
        box: { left: 10, top: 10, width: 100, height: 20 }
      }
    })
  ).toBe(MARKED);
  expect(await api.volumeCitations({ volumeId: '201' })).toBe(ROWS);
  expect((await api.volume({ volumeId: '201' })).images).toHaveLength(3);
  expect(api.calls.map((c) => c.name)).toEqual([
    'persons',
    'families',
    'person',
    'personLinks',
    'convert',
    'volumeCitations',
    'volume'
  ]);
  expect(api.inputsOf('person')).toEqual([{ personId: 1 }]);
  expect(api.inputsOf('persons')).toEqual([undefined]);
});

test('answers a call with what the test gave for its name, else with nothing', async () => {
  const api = memoryDatasetApi(
    { persons: [MATTI] },
    { answers: { addFact: async () => await Promise.resolve(3001) } }
  );
  const fact = {
    tag: 'BIRT',
    familyId: null,
    date: '1.1.1800',
    place: '',
    address: '',
    value: '',
    type: ''
  };
  expect(await api.addFact({ personId: 1, fact })).toBe(3001);
  await api.deleteReminder({ id: 9 });
  expect(api.inputsOf('deleteReminder')).toEqual([{ id: 9 }]);
  expect(api.inputsOf('addFact')).toEqual([{ personId: 1, fact }]);
});

test("fails in the server's words for what it wasn't given", async () => {
  const api = dataset();
  expect(await failure(api.person({ personId: 2 }))).toBe('person not found');
  expect(
    await failure(
      api.convert({
        citationId: 8,
        at: {
          volumeId: '201',
          image: 1,
          box: { left: 10, top: 10, width: 100, height: 20 }
        }
      })
    )
  ).toBe('citation not found');
  expect(await failure(api.volume({ volumeId: '202' }))).toBe(
    "volume not in the dataset's parishes"
  );
});

test('fails every call when down', async () => {
  const api = memoryDatasetApi({ persons: [MATTI] }, { down: true });
  expect(await failure(api.persons())).toBe(NOT_RESPONDING);
  expect(await failure(api.personLinks({ personId: 1 }).next())).toBe(
    NOT_RESPONDING
  );
});

test('rejects with the reason once aborted', async () => {
  const api = dataset();
  const reason = new Error('superseded');
  expect(await failure(api.persons(AbortSignal.abort(reason)))).toBe(reason);
});

test('rejects with the reason when aborted after asking, even once answered', async () => {
  const api = dataset();
  const abort = new AbortController();
  const reason = new Error('superseded');
  const asked = api.person({ personId: 1 }, abort.signal);
  abort.abort(reason);
  expect(await failure(asked)).toBe(reason);
});
