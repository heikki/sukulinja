import { expect, test } from 'bun:test';

import { memoryDatasetApi } from '@/client/dataset-api/memory';
import { servedDataset } from '@/client/dataset-api/served';
import type { PhotoRow } from '@/common/types';
import { memoryAstia } from '@/server/citations/testing';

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

// Which files are pictures, and which the dataset has, are the server's.
async function served<T>(
  run: (photos: ReturnType<typeof openPhotos>) => Promise<T>
) {
  const dataset = await servedDataset(
    '0 @I1@ INDI\n1 NAME Matti /Esimerkki/\n',
    memoryAstia({})
  );
  try {
    return await run(openPhotos(dataset.api));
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
  await served(async (photos) => {
    photos.load();
    const going = photos.add([picture('a.jpg'), picture('b.jpg')]);
    expect(photos.adding.get()).toEqual({ done: 0, of: 2 });
    const first = await going;
    expect(first).toMatchObject({ people: [] });
    expect(photos.adding.get()).toBeNull();
    await Bun.sleep(10);
    expect(photos.all.get()).toHaveLength(2);
  });
});

test('one the dataset has already is the one answered', async () => {
  await served(async (photos) => {
    const first = await photos.add([picture('c.jpg')]);
    expect(await photos.add([picture('c.jpg')])).toEqual(first);
  });
});
