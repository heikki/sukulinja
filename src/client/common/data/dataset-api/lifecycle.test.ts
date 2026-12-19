// Tests the lifecycle adapter against the server of the app, in-process. The
// tests follow the whole life of a dataset, from upload to delete, as the
// chooser asks for it.

import { Database } from 'bun:sqlite';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { juvaAstia } from '@/server/books/testing';
import { DatasetRegistry } from '@/server/datasets/registry';
import { createApi, createStaticFetch } from '@/server/server';
import { trusted } from '@/shared/trusted';
import type { Change } from '@/shared/types';

import { ApiError } from '.';
import { openLifecycleApi } from './lifecycle';
import type { ImportHooks, LifecycleApi } from './lifecycle';

// A made-up person.
const GEDCOM =
  '0 HEAD\n1 GEDC\n2 VERS 5.5.1\n0 @I1@ INDI\n1 NAME Matti /Esimerkki/\n0 TRLR\n';

let root = '';
let api: LifecycleApi = openLifecycleApi();
let serve: ((req: Request) => Promise<Response>) | null = null;

// The app as it starts over the data folder in `root`.
function launch() {
  serve = createStaticFetch({
    api: createApi(new DatasetRegistry(join(root, 'data')), {
      astia: juvaAstia(),
      exportDir: join(root, 'Downloads')
    }),
    staticRoots: []
  });
  api = openLifecycleApi({ fetch: serve, origin: 'http://localhost' });
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'lifecycle-api-'));
  launch();
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

// The error of the call. The call must fail. An ApiError gives its words.
async function failure(call: Promise<unknown>) {
  return await call
    .then(() => 'succeeded')
    .catch((err: unknown) => (err instanceof ApiError ? err.message : err));
}

// Hooks that keep each step of the import.
function recording() {
  const steps: string[] = [];
  const hooks: ImportHooks = {
    progress: (message) => {
      steps.push(message);
    }
  };
  return { hooks, steps };
}

async function upload(name = 'Tree', file = 'tree.ged') {
  return await api.importFile(
    { file: new File([GEDCOM], file), name },
    recording().hooks
  );
}

// Makes the dataset look as if an older version built it, as the app finds it
// when it starts.
function outdate(slug: string) {
  const db = new Database(join(root, 'data', slug, 'db.sqlite'));
  db.run('PRAGMA user_version = 0');
  db.close();
  launch();
}

test('a dataset from upload to delete', async () => {
  expect(await api.list()).toEqual([]);

  const first = recording();
  const made = await api.importFile(
    { file: new File([GEDCOM], 'tree.ged'), name: 'Tree' },
    first.hooks
  );
  expect(made).toMatchObject({
    slug: 'tree',
    displayName: 'Tree',
    personCount: 1,
    sourceFilename: 'tree.ged'
  });
  expect(first.steps).toContain('Parsing GEDCOM…');

  await api.remove('tree');
  expect(await api.list()).toEqual([]);
  expect(await failure(api.remove('tree'))).toBe('dataset not found');
});

test("an import doesn't replace a dataset, as its tree is edited in the app", async () => {
  await upload();
  const refused =
    "There's a dataset named Tree already. Import this under another name.";
  expect(await failure(upload('Tree', 'again.ged'))).toBe(refused);
  // The same is true when an older version built it. The app deletes it first.
  outdate('tree');
  expect(await failure(upload('Tree', 'again.ged'))).toBe(refused);
  expect((await api.list()).map((d) => d.outdated)).toEqual(['older']);
});

// The action of each Change of the dataset, newest first.
async function changesDone(slug: string) {
  const res = await serve!(
    new Request(`http://localhost/d/${slug}/api/changes`, {
      method: 'POST',
      body: '{}'
    })
  );
  const all = trusted<Change[]>(await res.json());
  return all.map((c) => c.what);
}

test('an import is a Change', async () => {
  await upload();
  expect(await changesDone('tree')).toEqual([
    { kind: 'import', file: 'tree.ged' }
  ]);
});

test('a new dataset starts with its first person, a Change on them', async () => {
  const first = { given: 'Matti', surname: 'Esimerkki', sex: 'M' } as const;
  const info = await api.create({ name: 'Uusi suku', ...first });
  expect(info).toMatchObject({
    slug: 'uusi-suku',
    displayName: 'Uusi suku',
    personCount: 1
  });
  expect(await changesDone('uusi-suku')).toEqual([{ kind: 'new-dataset' }]);
  expect(await failure(api.create({ name: 'Uusi suku', ...first }))).toBe(
    "There's a dataset named Uusi suku already."
  );
  expect(
    await failure(
      api.create({ name: 'Toinen', ...first, given: '', surname: '' })
    )
  ).toBe('Write a name.');
  expect(await failure(api.create({ name: '!!!', ...first }))).toBe(
    'The name needs a letter or a digit.'
  );
});

test("an upload it can't read is refused", async () => {
  expect(await failure(upload('Tree', 'tree.txt'))).toBe(
    'expected a .ged, .gedcom or .gdz file'
  );
  expect(await failure(upload('!!!'))).toBe(
    'The name needs a letter or a digit.'
  );
});

test('an export is saved into Downloads, under a free name', async () => {
  await upload();
  const downloads = join(root, 'Downloads');
  expect(await api.exportAs('tree')).toEqual({
    path: join(downloads, 'tree.gdz')
  });
  expect(await api.exportAs('tree')).toEqual({
    path: join(downloads, 'tree-2.gdz')
  });
});

test("an export of a dataset that isn't there, or won't open, says why", async () => {
  expect(await failure(api.exportAs('nope'))).toBe('dataset not found: nope');
  await upload();
  outdate('tree');
  expect(await failure(api.exportAs('tree'))).toBe(
    'This dataset was made by an older version of the app, from before schema 14.'
  );
});

test('a duplicate keeps the Changes, and a Change tells its origin', async () => {
  await upload();
  const info = await api.duplicate('tree', 'Tree copy');
  expect(info).toMatchObject({
    slug: 'tree-copy',
    displayName: 'Tree copy',
    personCount: 1
  });
  expect(await changesDone('tree-copy')).toEqual([
    { kind: 'new-dataset', copied: { from: 'Tree', people: 1 } },
    { kind: 'import', file: 'tree.ged' }
  ]);
  expect(await failure(api.duplicate('tree', 'Tree'))).toBe(
    "There's a dataset named Tree already."
  );
  expect(await failure(api.duplicate('tree', '!!!'))).toBe(
    'The name needs a letter or a digit.'
  );
  expect(await failure(api.duplicate('nope', 'Other'))).toBe(
    'dataset not found: nope'
  );
});

test('a rename moves the dataset to the slug of its new name', async () => {
  await upload();
  await upload('Other', 'other.ged');
  expect(await api.rename('tree', 'Puu')).toMatchObject({
    slug: 'puu',
    displayName: 'Puu'
  });
  expect(await api.rename('puu', 'PUU')).toMatchObject({
    slug: 'puu',
    displayName: 'PUU'
  });
  expect(await failure(api.rename('puu', 'Other'))).toBe(
    "There's a dataset named Other already."
  );
  expect((await api.list()).map((d) => d.slug)).toEqual(['other', 'puu']);
  expect(await changesDone('puu')).toEqual([
    { kind: 'import', file: 'tree.ged' }
  ]);
});
