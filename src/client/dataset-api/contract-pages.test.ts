// Tests the page numbers of a Volume, as the server of the app sets, marks and
// locks them. The memory fake counts the pages of a Volume from its pins in the
// same way as the server.

import { afterEach, beforeEach, expect, test } from 'bun:test';

import { servedDataset } from '@test/served-dataset';

import { IMAGES, juvaAstia, VOLUMES } from '@/server/citations/testing';

import { ApiError } from './';
import type { DatasetApi } from './';
import { askedTally } from './contract-coverage';
import { memoryDatasetApi } from './memory';

// This uses an id in the Astia form. The routes of the app take only such ids.
const VOLUME = '201';

let served: Awaited<ReturnType<typeof servedDataset>> | null = null;
let api: DatasetApi | null = null;

beforeEach(async () => {
  const astia = juvaAstia(undefined, { [VOLUME]: VOLUMES['juva-1'] });
  served = await servedDataset(
    '0 @I1@ INDI\n1 NAME Matti /Esimerkki/\n',
    astia
  );
  ({ api } = served);
});

// The calls to the served datasets of this file, over all its tests.
const tally = askedTally();

afterEach(async () => {
  tally.add(served);
  await served?.close();
});

test("a Volume's pages, set by hand and cleared", async () => {
  const at = { volumeId: VOLUME, volume: VOLUMES['juva-1'] };
  const counted = await api!.volumePages(at);
  expect(counted.images.slice(0, 2)).toEqual([
    { image: 1, pages: [1], by: null },
    { image: 2, pages: [2], by: null }
  ]);
  const set = { ...at, image: 5 };
  const served = await api!.setImagePage({ ...set, pages: [40] });
  expect(served.images.slice(3, 7)).toEqual([
    { image: 4, pages: [39], by: null },
    { image: 5, pages: [40], by: 'hand' },
    { image: 6, pages: [41], by: null },
    { image: 7, pages: [42], by: null }
  ]);
  const cleared = await api!.clearVolumePages(at);
  expect(cleared.images[4]).toEqual({ image: 5, pages: [5], by: null });
});

test('the memory fake counts the pages from the pins as the server does', async () => {
  const at = { volumeId: VOLUME, volume: VOLUMES['juva-1'] };
  await api!.setImagePage({ ...at, image: 3, pages: [4, 5] });
  const served = await api!.setImagePage({ ...at, image: 10, pages: [12] });
  const pins = served.images.flatMap(({ image, pages, by }) =>
    by === 'hand' ? [{ image, pages, by }] : []
  );
  const fake = memoryDatasetApi({
    volumes: { [VOLUME]: { images: IMAGES, citations: [], pins } }
  });
  expect(await fake.volumePages(at)).toEqual(served);
});

test("one page typed stays one, though the Volume's other pins are a spread's two", async () => {
  const at = { volumeId: VOLUME, volume: VOLUMES['juva-1'] };
  await api!.setImagePage({ ...at, image: 3, pages: [4, 5] });
  const served = await api!.setImagePage({ ...at, image: 10, pages: [12] });
  expect(served.images[9]).toEqual({ image: 10, pages: [12], by: 'hand' });
});

test("a Volume's page numbers marked as none are locked until the mark is taken off", async () => {
  const at = { volumeId: VOLUME, volume: VOLUMES['juva-1'] };
  expect(await api!.markPages({ ...at, as: 'none' })).toBe('none');
  const none = await api!.volumePages(at);
  expect(none.images[0]).toEqual({ image: 1, pages: [], by: null });
  const fake = memoryDatasetApi({
    volumes: { [VOLUME]: { images: IMAGES, citations: [], mark: 'none' } }
  });
  expect(await fake.volumePages(at)).toEqual(none);
  const set = { ...at, image: 5, pages: [40] };
  expect(api!.setImagePage(set)).rejects.toThrow(ApiError);
  expect(await api!.markPages({ ...at, as: null })).toBe('counted');
});

test('two Images set to have no page skip those between, and a page set there splits the run', async () => {
  const at = { volumeId: VOLUME, volume: VOLUMES['juva-1'] };
  async function set(image: number, pages: number[] | null) {
    const served = await api!.setImagePage({ ...at, image, pages });
    return served.images.filter((p) => p.image >= 2 && p.image <= 10);
  }
  await set(3, []);
  const run = { from: 3, to: 9 };
  expect(await set(9, [])).toEqual([
    { image: 2, pages: [2], by: null },
    { image: 3, pages: [], by: 'hand', skipped: run },
    ...[4, 5, 6, 7, 8].map((image) => ({
      image,
      pages: [],
      by: null,
      skipped: run
    })),
    { image: 9, pages: [], by: 'hand', skipped: run },
    { image: 10, pages: [3], by: null }
  ]);
  const split = await set(6, [40]);
  expect(split.map((p) => [p.image, p.pages, p.by, p.skipped])).toEqual([
    [2, [39], null, undefined],
    [3, [], 'hand', { from: 3, to: 5 }],
    [4, [], null, { from: 3, to: 5 }],
    [5, [], 'hand', { from: 3, to: 5 }],
    [6, [40], 'hand', undefined],
    [7, [], 'hand', { from: 7, to: 9 }],
    [8, [], null, { from: 7, to: 9 }],
    [9, [], 'hand', { from: 7, to: 9 }],
    [10, [41], null, undefined]
  ]);
});

// This test runs last, after all other tests here.
test('asks the operations the contract test counts on it for', () => {
  expect(tally.missing('contract-pages')).toEqual([]);
});
