import { expect, test } from 'bun:test';

import { memoryDatasetApi } from '@/client/common/data/dataset-api/memory';
import type { PhotoRow } from '@/shared/types';

import { openPhotos } from '.';

const LONE: PhotoRow = {
  id: 12,
  path: 'c.jpg',
  people: [],
  origin: null,
  title: null,
  description: null,
  date: null,
  place: null
};

test('asks for every Photo once shown, and again only once asked for', async () => {
  const api = memoryDatasetApi({ photos: { 12: LONE } });
  const photos = openPhotos(api);
  void photos.refresh();
  expect(api.calls).toEqual([]);
  photos.load();
  photos.load();
  await Bun.sleep(0);
  expect(photos.all.get()).toEqual([LONE]);
  void photos.refresh();
  expect(api.inputsOf('photos')).toHaveLength(2);
});

test("one that can't be reached says so", async () => {
  const photos = openPhotos(memoryDatasetApi({}, { down: true }));
  photos.load();
  await Bun.sleep(0);
  expect(photos.all.get()).toBe('failed');
});

test('chooses Photos in the Choose mode, and forgets them at its end', () => {
  const photos = openPhotos(memoryDatasetApi({ photos: { 12: LONE } }));
  photos.select(true);
  photos.choose(12);
  photos.choose(13);
  photos.choose(13);
  expect([...photos.chosen.get()]).toEqual([12]);
  photos.chooseOnly([12, 13]);
  expect([...photos.chosen.get()]).toEqual([12, 13]);
  photos.select(false);
  expect(photos.selecting.get()).toBe(false);
  expect(photos.chosen.get().size).toBe(0);
});

test('a Photo that the filter hides is not chosen', async () => {
  const photos = openPhotos(
    memoryDatasetApi({
      photos: { 12: LONE, 13: { ...LONE, id: 13, origin: 'Sedän kuvat' } }
    })
  );
  await photos.loaded();
  photos.select(true);
  photos.chooseOnly([12, 13]);
  photos.setFilter({ origin: 'Sedän kuvat' });
  expect([...photos.chosen.get()]).toEqual([13]);
});

test('the filter for no people shows the Photos with no person', async () => {
  const person = { personId: 1, box: null };
  const photos = openPhotos(
    memoryDatasetApi({
      photos: { 12: LONE, 13: { ...LONE, id: 13, people: [person] } }
    })
  );
  await photos.loaded();
  photos.setFilter({ noPeople: true });
  expect(photos.shown()).toEqual([LONE]);
});

test('the filter goes when the last Photo leaves its Origin', async () => {
  const api = memoryDatasetApi({
    photos: { 12: { ...LONE, origin: 'Albumi' } }
  });
  const photos = openPhotos(api);
  await photos.loaded();
  expect(photos.origins.get()).toEqual(['Albumi']);
  photos.setFilter({ origin: null });
  expect(photos.shown()).toEqual([]);
  photos.setFilter({ origin: 'Albumi' });
  expect(photos.shown()).toHaveLength(1);
  api.photos = async () => await Promise.resolve([LONE]);
  api.origins = async () => await Promise.resolve([]);
  await photos.refresh();
  expect(photos.filter.get()).toEqual({ all: true });
});
