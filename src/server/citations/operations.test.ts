// Tests the operations on the Citations of a dataset over HTTP, as the app
// serves them. The contract tests of the client check the answers and the
// refusals. These tests check what the client never sends: a body of the
// wrong form, and a method other than POST. They also check a count after a
// write from another process.

import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { juvaAstia, rippiCitation } from '@/server/books/testing';
import { DatasetRegistry } from '@/server/datasets/registry';
import { createApi, createStaticFetch } from '@/server/server';
import { trusted } from '@/shared/trusted';

import type { VisionReaders } from './index';

let root = '';

// A vision model that finds no one and costs nothing.
async function vision(
  ...[model]: Parameters<VisionReaders>
): ReturnType<VisionReaders> {
  return await Promise.resolve({
    models: { pages: model, entry: model },
    spend: () => ({
      [model]: { calls: 0, inputTokens: 0, outputTokens: 0, dollars: 0 }
    }),
    pageNumbers: async ({ image }) => await Promise.resolve({ pages: [image] }),
    findEntry: async () =>
      await Promise.resolve({ found: false, confidence: 0.9 }),
    findEntries: async (_, people) =>
      await Promise.resolve(
        people.map(() => ({ found: false, confidence: 0.9 }))
      )
  });
}

// The routes of the app over the data folder in `root`.
function served() {
  return createStaticFetch({
    api: createApi(new DatasetRegistry(join(root, 'data')), {
      astia: juvaAstia(),
      vision
    }),
    staticRoots: []
  });
}

let fetch = served();

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'citation-operations-'));
  fetch = served();
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

// Calls the operation `name` of the dataset (shared/operations).
async function op(name: string, body: unknown = {}) {
  return await fetch(
    new Request(`http://localhost/d/juva/api/${name}`, {
      method: 'POST',
      body: JSON.stringify(body)
    })
  );
}

async function status(name: string, body: unknown) {
  return (await op(name, body)).status;
}

// Matti with a church-book reference and a text source, and two other people.
async function seedDataset() {
  const staging = await new DatasetRegistry(join(root, 'data')).createStaging(
    'juva'
  );
  staging.db.run(
    "INSERT INTO persons (id, xref) VALUES (1, '@I1@'), (2, '@I2@'), (3, '@I3@')"
  );
  staging.db.run(
    "INSERT INTO names (person_id, full_text, sort_order) VALUES (1, 'Matti /Testinen/', 0)"
  );
  const insert = staging.db.prepare(
    `INSERT INTO citations (scope_type, scope_id, page, text, sort_order)
     VALUES ('person', 1, ?, ?, ?)`
  );
  const rippi = rippiCitation(5001, '1790 - 1796', 12);
  insert.run(rippi.page, rippi.text, 0);
  insert.run(null, 'Family bible', 1);
  await staging.commit();
}

const box = { left: 100, top: 500, width: 500, height: 50 };
const at = { volumeId: 'juva-1', image: 13, fileId: 'juva-1-f13', box };

test('a body of the wrong form is refused with what the operation expects', async () => {
  await seedDataset();
  const converts = [
    { volumeId: 'juva-1', image: 99, box },
    { image: 7, box },
    { volumeId: 'juva-1', image: '7', box },
    { volumeId: 'juva-1', image: 7, box: { left: 1 } },
    { volumeId: 'juva-1', box },
    // Every Conversion is at the entry and has a Box.
    { volumeId: 'juva-1', image: 7 },
    { volumeId: 'juva-1', image: 7, box: null }
  ].map(async (to) => await status('convert', { citationId: 1, at: to }));
  expect(await Promise.all(converts)).toEqual(Array<number>(7).fill(400));

  expect(await status('citeEntry', { at, people: [{}] })).toBe(400);
  const { box: _, ...unboxed } = at;
  expect(
    await status('citeEntry', { at: unboxed, people: [{ personId: 1 }] })
  ).toBe(400);

  const made = await op('citeEntry', {
    at: { ...at, event: 'CHR', text: 'Rippikirja' },
    people: [{ personId: 2, role: 'CHIL' }]
  });
  const [first] = trusted<Array<{ citation: { entryId: number } }>>(
    await made.json()
  );
  const entryId = first!.citation.entryId;
  const unread = [
    { text: 1 },
    { at: { image: 2 } },
    { event: 'BIRT' },
    // It names one person twice.
    { text: 'x', people: [{ personId: 3 }, { personId: 3 }] }
  ].map(async (edit) => await status('editEntry', { entryId, edit }));
  expect(await Promise.all(unread)).toEqual([400, 400, 400, 400]);

  const asked = {
    citationIds: [1],
    at: { volumeId: 'juva-1', image: 12 },
    model: 'claude-haiku-5-5'
  };
  expect(await status('findAllOnImage', { ...asked, model: 'gpt' })).toBe(400);
  expect(await status('findAllOnImage', { ...asked, citationIds: [] })).toBe(
    400
  );
  const volume = {
    volumeId: 'juva-1',
    volume: 'I Aa:1 Pää- ja rippikirjat (1790-1796)',
    model: 'gpt'
  };
  expect(await status('locateVolume', volume)).toBe(400);
});

test('an operation answers only a POST', async () => {
  await seedDataset();
  const got = await fetch(new Request('http://localhost/d/juva/api/citeEntry'));
  expect(got.status).toBe(405);
});

test("a parish's count of Citations is counted again once the dataset changes", async () => {
  await seedDataset();
  async function counted() {
    const res = await op('archiveCitations', { archiveId: '1212295491' });
    return (await res.json()) as unknown;
  }
  expect(await counted()).toEqual({ 'juva-1': 1 });
  // Another connection writes this, as another process would.
  const rippi = rippiCitation(5002, '1790 - 1796', 13);
  new DatasetRegistry(join(root, 'data'))
    .open('juva')
    .prepare(
      `INSERT INTO citations (scope_type, scope_id, page, text, sort_order)
       VALUES ('person', 1, ?, ?, 2)`
    )
    .run(rippi.page, rippi.text);
  expect(await counted()).toEqual({ 'juva-1': 2 });
});
