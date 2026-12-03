import { afterEach, expect, test } from 'bun:test';

import { servedDataset } from '@test/served-dataset';

import { memoryDatasetApi } from '@/client/common/data/dataset-api/memory';
import { openAppState } from '@/client/common/state';
import { openSelected } from '@/client/common/state/people/selected';
import { openViewer } from '@/client/common/state/viewer';
import { juvaAstia, VOLUMES } from '@/server/citations/testing';

import { surePages } from './volume-pages';

test("tells the pages the Volume's Page pins put on the Image shown", async () => {
  const pins = [{ image: 1, pages: [7], by: 'vision' as const }];
  const api = memoryDatasetApi({
    volumes: { '201': { images: 3, citations: [], pins } }
  });
  const viewer = openAppState(api).viewer;
  viewer.openImage({ volumeId: '201', volume: 'I Aa:201', image: 1 });
  expect(viewer.pages.here.get()).toBeNull();
  await Bun.sleep(0);
  expect(viewer.pages.here.get()).toEqual({
    image: 1,
    pages: [7],
    by: 'vision'
  });
  viewer.show(3);
  expect(viewer.pages.here.get()).toEqual({ image: 3, pages: [9], by: null });
});

const closing: Array<() => Promise<void>> = [];

afterEach(async () => {
  await Promise.all(
    closing.splice(0).map(async (close) => {
      await close();
    })
  );
});

// The server of the app with one Volume. The test records its calls.
async function served() {
  const astia = juvaAstia(undefined, { '201': VOLUMES['juva-1'] });
  const dataset = await servedDataset(
    '0 @I1@ INDI\n1 NAME Matti /Esimerkki/\n',
    astia
  );
  closing.push(async () => {
    await dataset.close();
  });
  return memoryDatasetApi({}, { answers: dataset.api });
}

const AT = { volumeId: '201', volume: VOLUMES['juva-1'] };

test("a page set by hand on the Image shown is told, and the Volume's citations reloaded", async () => {
  const api = await served();
  const viewer = openAppState(api).viewer;
  viewer.openImage({ ...AT, image: 2 });
  await Bun.sleep(20);
  await viewer.pages.setHere([12]);
  expect(viewer.pages.here.get()).toEqual({
    image: 2,
    pages: [12],
    by: 'hand'
  });
  expect(api.calls.slice(-3)).toEqual([
    { name: 'setImagePage', input: { ...AT, image: 2, pages: [12] } },
    { name: 'volumeCitations', input: { volumeId: '201' } },
    { name: 'volumePages', input: AT }
  ]);
});

test("the Volume's page numbers are cleared, and its citations reloaded", async () => {
  const api = await served();
  await api.setImagePage({ ...AT, image: 2, pages: [8] });
  const viewer = openAppState(api).viewer;
  viewer.openImage({ ...AT, image: 2 });
  await Bun.sleep(20);
  expect(viewer.pages.pinned.get()).toBe(1);
  await viewer.pages.clearVolume();
  expect(viewer.pages.pinned.get()).toBe(0);
  expect(api.calls.slice(-3).map((c) => c.name)).toEqual([
    'clearVolumePages',
    'volumeCitations',
    'volumePages'
  ]);
});

test("the Volume's page numbers are known locked, and read again once unmarked", async () => {
  const api = await served();
  await api.markPages({ ...AT, as: 'checked' });
  const viewer = openViewer(api, openSelected(api));
  viewer.openImage({ ...AT, image: 2 });
  await Bun.sleep(20);
  expect(viewer.pages.locked.get()).toBe(true);
  await api.markPages({ ...AT, as: null });
  await viewer.pages.load('201');
  expect(viewer.pages.locked.get()).toBe(false);
});

test('only a checked or hand-set page is sure', () => {
  const counted = { image: 4, pages: [475], by: null };
  expect(surePages(counted, 'counted')).toEqual([]);
  expect(surePages({ ...counted, by: 'vision' }, 'read')).toEqual([]);
  expect(surePages({ ...counted, by: 'hand' }, 'read')).toEqual([475]);
  expect(surePages(counted, 'checked')).toEqual([475]);
  expect(surePages(null, 'checked')).toEqual([]);
});
