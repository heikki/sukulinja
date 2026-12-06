import { expect, test } from 'bun:test';

import { memoryDatasetApi } from '@/client/common/data/dataset-api/memory';
import type { PersonDetails } from '@/shared/types';

import { openNotes } from './notes';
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

test('saves on the Selected person', async () => {
  const api = memoryDatasetApi({ details: { 1: MATTI } });
  const selected = openSelected(api, { grace: 0 });
  const notes = openNotes(api, selected);
  await selected.select(1);
  api.calls.length = 0;
  await notes.add(null, 'Lehdessä');
  await notes.add(7, 'Kotona');
  await notes.edit(3, 'Pappilassa');
  await notes.remove(3);
  expect(api.calls).toEqual([
    { name: 'addNote', input: { personId: 1, factId: null, text: 'Lehdessä' } },
    { name: 'addNote', input: { personId: 1, factId: 7, text: 'Kotona' } },
    { name: 'editNote', input: { personId: 1, noteId: 3, text: 'Pappilassa' } },
    { name: 'deleteNote', input: { personId: 1, noteId: 3 } }
  ]);
});
