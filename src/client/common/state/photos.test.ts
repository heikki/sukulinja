import { expect, test } from 'bun:test';

import { servedDataset } from '@test/served-dataset';

import { memoryDatasetApi } from '@/client/common/data/dataset-api/memory';
import type { MemoryDatasetApi } from '@/client/common/data/dataset-api/memory';
import { memoryAstia } from '@/server/citations/testing';
import type { PhotoRow } from '@/shared/types';

import { openPhotos } from './photos';

const LONE: PhotoRow = { id: 12, path: 'c.jpg', people: [] };

test('asks for every Photo once shown, and again only once asked for', async () => {
  const api = memoryDatasetApi({ photos: { 12: LONE } });
  const photos = openPhotos(api);
  photos.refresh();
  expect(api.calls).toEqual([]);
  photos.load();
  photos.load();
  await Bun.sleep(0);
  expect(photos.all.get()).toEqual([LONE]);
  photos.refresh();
  expect(api.inputsOf('photos')).toHaveLength(2);
});

test("one that can't be reached says so", async () => {
  const photos = openPhotos(memoryDatasetApi({}, { down: true }));
  photos.load();
  await Bun.sleep(0);
  expect(photos.all.get()).toBe('failed');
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
      // eslint-disable-next-line no-await-in-loop -- a turn at a time
      await Bun.sleep(1);
    }
    expect(photos.all.get()).toHaveLength(2);
    expect(api.calls.map((c) => c.name)).toEqual([
      'photos',
      'addPhoto',
      'addPhoto',
      'photos'
    ]);
  });
});

test('one the dataset has already is the one answered', async () => {
  await served(async (photos) => {
    const first = await photos.add([picture('c.jpg')]);
    expect(await photos.add([picture('c.jpg')])).toEqual(first);
  });
});
