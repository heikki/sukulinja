import { expect, test } from 'bun:test';

import { memoryDatasetApi } from '@/client/shared/data/dataset-api/memory';

import { openAssistant } from './assistant';

const SPEND = {
  calls: 2,
  inputTokens: 2000,
  outputTokens: 200,
  dollars: 0.012
};

test('asks, showing what it reads and the answer as it comes', async () => {
  const api = memoryDatasetApi({
    assistant: [
      [
        { type: 'conversation', id: 'c1' },
        { type: 'reading', label: 'Finding people named Matti' },
        { type: 'text', text: 'Matti ' },
        { type: 'text', text: 'Esimerkki.' },
        { type: 'done', spend: SPEND, ended: 'answered' }
      ],
      [
        { type: 'conversation', id: 'c1' },
        { type: 'text', text: 'Taas.' },
        { type: 'done', spend: SPEND, ended: 'answered' }
      ]
    ]
  });
  const assistant = openAssistant(api);
  await assistant.ask('Kuka on Matti?', { personId: 1, onChart: [] });
  expect(assistant.exchanges.get()).toEqual([
    {
      question: 'Kuka on Matti?',
      answer: 'Matti Esimerkki.',
      reading: ['Finding people named Matti'],
      shown: [],
      ended: 'answered',
      failed: null
    }
  ]);
  expect(assistant.spend.get()).toEqual(SPEND);
  await assistant.ask('Taas', { personId: null, onChart: [] });
  expect(api.inputsOf('ask')).toMatchObject([
    { text: 'Kuka on Matti?', conversation: null },
    { text: 'Taas', conversation: 'c1' }
  ]);
  expect(assistant.busy.get()).toBe(false);
});

test('moves the view where the assistant shows, and says so', async () => {
  const on = { kind: 'person', personId: 2 } as const;
  const api = memoryDatasetApi({
    assistant: [
      [
        { type: 'conversation', id: 'c1' },
        { type: 'shown', on, label: 'Selected Liisa Malli (1805–1870)' },
        { type: 'done', spend: SPEND, ended: 'answered' }
      ]
    ]
  });
  const moved: unknown[] = [];
  const assistant = openAssistant(api, {
    show: (to) => {
      moved.push(to);
    }
  });
  await assistant.ask('Näytä Liisa', { personId: 1, onChart: [] });
  expect(moved).toEqual([on]);
  expect(assistant.exchanges.get()[0]!.shown).toEqual([
    'Selected Liisa Malli (1805–1870)'
  ]);
});

test('shows why a question failed', async () => {
  const api = memoryDatasetApi({
    assistant: [
      [
        { type: 'conversation', id: 'c1' },
        { type: 'error', message: 'No key.' }
      ]
    ]
  });
  const assistant = openAssistant(api);
  await assistant.ask('Hei', { personId: null, onChart: [] });
  expect(assistant.exchanges.get()[0]!.failed).toBe('No key.');
});

test('says the app could not be reached', async () => {
  const assistant = openAssistant(memoryDatasetApi({}, { down: true }));
  await assistant.ask('Hei', { personId: null, onChart: [] });
  expect(assistant.exchanges.get()[0]!.failed).toBe(
    'The app is not responding.'
  );
});

test('a new conversation forgets the old one', async () => {
  const api = memoryDatasetApi({
    assistant: [[{ type: 'conversation', id: 'c1' }]]
  });
  const assistant = openAssistant(api);
  await assistant.ask('Hei', { personId: null, onChart: [] });
  await assistant.restart();
  expect(assistant.exchanges.get()).toEqual([]);
  expect(api.calls.map((c) => c.name)).toEqual(['ask', 'forgetConversation']);
  expect(api.inputsOf('forgetConversation')).toEqual([{ id: 'c1' }]);
});
