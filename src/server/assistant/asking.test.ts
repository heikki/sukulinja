import { expect, test } from 'bun:test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { memoryAstia } from '@/server/books/testing';
import { openCitations } from '@/server/citations';
import { memoryKeyStore } from '@/server/common/claude/key';
import { withoutEnvironmentKeys } from '@/server/common/claude/testing';
import { openDb } from '@/server/common/database/db';
import { openServices } from '@/server/datasets/services';
import { parseGedcom } from '@/server/gedcom/parser';
import { importGedcom } from '@/server/import/gedcom';
import { OPERATIONS } from '@/shared/operations';
import { trusted } from '@/shared/trusted';
import type { AssistantEvent } from '@/shared/types';

import { assistantOperations, NO_KEY } from './asking';
import type { Model } from './model';
import { answer, scripted } from './testing';

const SCANS = openCitations(join(tmpdir(), 'assistant-asking-unread'), {
  astia: memoryAstia({}),
  datasets: async () => await Promise.resolve([])
});

const GEDCOM = [
  '0 @I1@ INDI',
  '1 NAME Matti /Esimerkki/',
  '1 BIRT',
  '2 DATE 1801',
  '1 DEAT',
  '2 DATE 1860',
  ''
].join('\n');

withoutEnvironmentKeys();

function operationsWith(model: Model, key: string | null = 'sk-test') {
  const db = openDb(':memory:');
  importGedcom(db, parseGedcom(GEDCOM), () => null);
  const keys: Array<string | null> = [];
  const ops = assistantOperations(
    openServices(db, SCANS.forDataset(db), tmpdir()),
    {
      keyStore: memoryKeyStore(key),
      model: (k) => {
        keys.push(k);
        return model;
      }
    },
    // The app applies Proposals over its own server (state/proposal.test).
    async () => await Promise.reject(new Error('not applied here'))
  );
  return { ops, keys };
}

// Asks the body as the route reads it, and gives every event.
async function ask(
  ops: ReturnType<typeof assistantOperations>,
  body: Record<string, unknown>
) {
  const events: AssistantEvent[] = [];
  const asked = OPERATIONS.ask.read(body)!;
  for await (const event of await ops.ask(
    asked,
    new AbortController().signal
  )) {
    events.push(event);
  }
  return events;
}

test('a question reads through the tools and is answered', async () => {
  const { model, asked } = scripted([
    answer(
      [
        {
          type: 'tool_use',
          id: 't1',
          name: 'find_persons',
          input: { name: 'Matti', bornFrom: null, bornTo: null }
        }
      ],
      'tool_use'
    ),
    answer([{ type: 'text', text: 'Matti Esimerkki (1801–1860).' }], 'end_turn')
  ]);
  const { ops, keys } = operationsWith(model);
  const events = await ask(ops, {
    conversation: null,
    text: 'Kuka on Matti?',
    personId: 1
  });
  expect(keys).toEqual(['sk-test']);
  expect(events[0]!.type).toBe('conversation');
  expect(events.slice(1)).toEqual([
    { type: 'reading', label: 'Finding people named Matti' },
    { type: 'text', text: 'Matti Esimerkki (1801–1860).' },
    {
      type: 'done',
      ended: 'answered',
      spend: {
        calls: 2,
        inputTokens: 2000,
        outputTokens: 200,
        dollars: 0.012
      }
    }
  ]);
  // The question has the screen data, and the tool answer goes back.
  expect(asked[0]!.messages[0]).toEqual({
    role: 'user',
    content: [
      {
        type: 'text',
        text: 'On screen: {"id":1,"name":"Matti Esimerkki","born":1801,"died":1860}'
      },
      { type: 'text', text: 'Kuka on Matti?' }
    ]
  });
  const results = trusted<Array<{ type: string; content: string }>>(
    asked[1]!.messages[2]!.content
  );
  expect(results[0]!.type).toBe('tool_result');
  expect(JSON.parse(results[0]!.content)).toMatchObject({ matched: 1 });
});

test('reading a person names them, not their id', async () => {
  const { model } = scripted([
    answer(
      [{ type: 'tool_use', id: 't1', name: 'person', input: { id: 1 } }],
      'tool_use'
    ),
    answer([{ type: 'text', text: 'Hän on Matti.' }], 'end_turn')
  ]);
  const { ops } = operationsWith(model);
  const events = await ask(ops, {
    conversation: null,
    text: 'Kuka tämä on?',
    personId: 1
  });
  expect(events[1]).toEqual({
    type: 'reading',
    label: 'Reading Matti Esimerkki'
  });
});

test('a conversation goes on with what was said before', async () => {
  const { model, asked } = scripted([
    answer([{ type: 'text', text: 'Hei.' }], 'end_turn'),
    answer([{ type: 'text', text: 'Taas.' }], 'end_turn')
  ]);
  const { ops } = operationsWith(model);
  const first = await ask(ops, { text: 'Hei', personId: null });
  const { id } = trusted<{ id: string }>(first[0]);
  const second = await ask(ops, { conversation: id, text: 'Taas' });
  expect(second[0]).toEqual({ type: 'conversation', id });
  expect(asked[1]!.messages).toHaveLength(3);
  expect(second.at(-1)).toMatchObject({ spend: { calls: 2 } });
});

test('says where to add a key when there is none', async () => {
  const { model } = scripted([]);
  const { ops } = operationsWith(model, null);
  const events = await ask(ops, { text: 'Hei' });
  expect(events.at(-1)).toEqual({ type: 'error', message: NO_KEY });
});

test('a declined question ends the turn', async () => {
  const { model } = scripted([answer([], 'refusal')]);
  const { ops } = operationsWith(model);
  const events = await ask(ops, { text: 'Hei' });
  expect(events.at(-1)).toMatchObject({ type: 'done', ended: 'declined' });
});

test('refuses a question with no words', () => {
  expect(OPERATIONS.ask.read({ text: ' ' })).toBeNull();
});

test('forgets a conversation', async () => {
  const { model, asked } = scripted([
    answer([{ type: 'text', text: 'Hei.' }], 'end_turn'),
    answer([{ type: 'text', text: 'Uusi.' }], 'end_turn')
  ]);
  const { ops } = operationsWith(model);
  const first = await ask(ops, { text: 'Hei' });
  const { id } = trusted<{ id: string }>(first[0]);
  await ops.forgetConversation({ id }, new AbortController().signal);
  const again = await ask(ops, { conversation: id, text: 'Uusi' });
  expect(again[0]).not.toMatchObject({ id });
  expect(asked[1]!.messages).toHaveLength(1);
});

test('a batch is proposed as one item, those that cannot be left out', async () => {
  function remind(personId: number) {
    return { personId, text: 'Katso.' };
  }
  const { model, asked } = scripted([
    answer(
      [
        {
          type: 'tool_use',
          id: 't1',
          name: 'remind_many',
          input: { changes: [remind(1), remind(9)], reason: 'Tarkista.' }
        }
      ],
      'tool_use'
    ),
    answer([{ type: 'text', text: 'Ehdotin.' }], 'end_turn')
  ]);
  const { ops } = operationsWith(model);
  const events = await ask(ops, { conversation: null, text: 'Muistuta' });
  expect(events).toContainEqual({
    type: 'proposed',
    item: {
      id: 1,
      label: 'Remind on Matti Esimerkki: Katso.',
      reason: 'Tarkista.',
      examples: []
    }
  });
  const results = trusted<Array<{ content: string }>>(
    asked[1]!.messages[2]!.content
  );
  expect(results[0]!.content).toBe(
    'Proposed 1 as item #1. Left out: #2: No such person.'
  );
});
