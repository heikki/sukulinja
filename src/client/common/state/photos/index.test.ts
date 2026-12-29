import { expect, test } from 'bun:test';

import { servedDataset } from '@test/served-dataset';

import { ApiError } from '@/client/common/data/dataset-api';
import { memoryDatasetApi } from '@/client/common/data/dataset-api/memory';
import type { MemoryDatasetApi } from '@/client/common/data/dataset-api/memory';
import { memoryAstia } from '@/server/books/testing';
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

test('new pictures wait, and ask for the Photos again after a failed load', async () => {
  const api = memoryDatasetApi({ photos: { 12: LONE } });
  const answer = api.photos;
  api.photos = async () => await Promise.reject(new ApiError('down'));
  const photos = openPhotos(api);
  await photos.loaded();
  expect(photos.all.get()).toBe('failed');
  api.photos = answer;
  const files = [picture('a.jpg')];
  await photos.wait(files);
  expect(photos.waiting.get()).toEqual({ files, origin: '' });
  expect(photos.all.get()).toEqual([LONE]);
  photos.stopWaiting();
  expect(photos.waiting.get()).toBeNull();
  // A stop during the load drops the pictures too.
  const late = photos.wait(files);
  photos.stopWaiting();
  await late;
  expect(photos.waiting.get()).toBeNull();
});

function picture(name: string, type = 'image/jpeg') {
  return new File([name], name, { type });
}

// The server decides which files are pictures and which files the dataset has.
// The fake records its calls.
async function served<T>(
  run: (
    photos: ReturnType<typeof openPhotos>,
    api: MemoryDatasetApi
  ) => Promise<T>
) {
  const dataset = await servedDataset(
    '0 @I1@ INDI\n1 NAME Matti /Esimerkki/\n',
    memoryAstia({})
  );
  const api = memoryDatasetApi({}, { answers: dataset.api });
  try {
    return await run(openPhotos(api), api);
  } finally {
    await dataset.close();
  }
}

test("says why one wasn't added, and adds the rest", async () => {
  await served(async (photos) => {
    const first = await photos.add([
      picture('kirje.pdf', 'application/pdf'),
      picture('a.jpg')
    ]);
    expect(first).not.toBeNull();
    expect(photos.refused.get()).toEqual(["kirje.pdf isn't a picture"]);
    photos.dismiss();
    expect(photos.refused.get()).toEqual([]);
  });
});

test('adds pictures one after another, and lists them again', async () => {
  await served(async (photos, api) => {
    photos.load();
    const going = photos.add([picture('a.jpg'), picture('b.jpg')]);
    expect(photos.adding.get()).toEqual({ done: 0, of: 2 });
    const first = await going;
    expect(first).toMatchObject({ people: [] });
    expect(photos.adding.get()).toBeNull();
    // The state lists the Photos again after it adds both.
    for (let turn = 0; turn < 100; turn++) {
      const all = photos.all.get();
      if (Array.isArray(all) && all.length === 2) break;
      await Bun.sleep(1);
    }
    expect(photos.all.get()).toHaveLength(2);
    expect(api.calls.map((c) => c.name)).toEqual([
      'photos',
      'origins',
      'addPhoto',
      'addPhoto',
      'photos',
      'origins'
    ]);
  });
});

test('gives the added pictures one Origin, and the filter shows them', async () => {
  await served(async (photos, api) => {
    photos.load();
    const first = await photos.add(
      [picture('a.jpg'), picture('b.jpg')],
      'Sedän kuvat'
    );
    expect(first).toMatchObject({ origin: 'Sedän kuvat' });
    expect(api.inputsOf('setOrigin')).toMatchObject([
      { photoIds: [expect.any(Number), expect.any(Number)] }
    ]);
    await photos.loaded();
    for (let turn = 0; turn < 100; turn++) {
      if (photos.origins.get().length === 1) break;
      await Bun.sleep(1);
    }
    expect(photos.origins.get()).toEqual(['Sedän kuvat']);
    photos.setFilter({ origin: 'Sedän kuvat' });
    expect(photos.shown()).toHaveLength(2);
    photos.setFilter({ origin: null });
    expect(photos.shown()).toEqual([]);
    // The last Photo leaves the Origin, so its filter goes.
    photos.setFilter({ origin: 'Sedän kuvat' });
    await photos.setOrigin(
      photos.shown().map((p) => p.id),
      null
    );
    void photos.refresh();
    await photos.loaded();
    for (let turn = 0; turn < 100; turn++) {
      if (photos.origins.get().length === 0) break;
      await Bun.sleep(1);
    }
    expect(photos.filter.get()).toEqual({ all: true });
  });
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

test('one the dataset has already is the one answered', async () => {
  await served(async (photos) => {
    const first = await photos.add([picture('c.jpg')]);
    expect(await photos.add([picture('c.jpg')])).toEqual(first);
  });
});

test('new Photos start with the Origin of the filter, else the last one', async () => {
  // The Photos are in the order of the Timeline, not of their add.
  const photos = openPhotos(
    memoryDatasetApi({
      photos: {
        3: { ...LONE, id: 3, origin: 'Sedän kuvat' },
        4: { ...LONE, id: 4 },
        1: { ...LONE, id: 1, origin: 'Albumi' }
      }
    })
  );
  async function first() {
    await photos.wait([picture('a.jpg')]);
    return photos.waiting.get()?.origin;
  }
  expect(await first()).toBe('Sedän kuvat');
  photos.setFilter({ origin: 'Albumi' });
  expect(await first()).toBe('Albumi');
  photos.setFilter({ origin: null });
  expect(await first()).toBe('');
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
