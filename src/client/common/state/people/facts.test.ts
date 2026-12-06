import { expect, test } from 'bun:test';

import { ApiError } from '@/client/common/data/dataset-api';
import { memoryDatasetApi } from '@/client/common/data/dataset-api/memory';
import type { PersonDetails } from '@/shared/types';

import { openFacts } from './facts';
import { openSelected } from './selected';

const MATTI: PersonDetails = {
  id: 1,
  name: 'Matti Esimerkki',
  sex: 'M',
  facts: [],
  marriages: [],
  notes: [],
  citations: [],
  photos: []
};

const BLANK = { date: '', place: '', address: '', value: '', type: '' };

function opened(down = false) {
  const api = memoryDatasetApi(
    { details: { 1: MATTI }, places: ['Juva', 'Haukivuori'] },
    { down }
  );
  const selected = openSelected(api, { grace: 0 });
  const facts = openFacts(api, selected);
  return { api, selected, facts };
}

test('saves on the Selected person', async () => {
  const { api, selected, facts } = opened();
  await selected.select(1);
  api.calls.length = 0;
  const birth = { ...BLANK, tag: 'BIRT', familyId: null, date: '1761' };
  await facts.add(birth);
  await facts.edit(7, { ...BLANK, date: '1762' });
  await facts.remove(7);
  expect(api.calls).toEqual([
    { name: 'addFact', input: { personId: 1, fact: birth } },
    {
      name: 'editFact',
      input: { personId: 1, factId: 7, fields: { ...BLANK, date: '1762' } }
    },
    { name: 'deleteFact', input: { personId: 1, factId: 7 } }
  ]);
});

test('a refusal is thrown', async () => {
  const { selected, facts } = opened(true);
  void selected.select(1);
  const refused = await facts
    .add({ ...BLANK, tag: 'BIRT', familyId: null })
    .catch((err: unknown) => err);
  expect(refused).toBeInstanceOf(ApiError);
});

test('suggests the dataset’s places once asked', async () => {
  const { facts } = opened();
  expect(facts.places.get()).toEqual([]);
  facts.loadPlaces();
  await Bun.sleep(0);
  expect(facts.places.get()).toEqual(['Juva', 'Haukivuori']);
});
