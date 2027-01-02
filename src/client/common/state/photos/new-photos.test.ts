import { expect, test } from 'bun:test';

import { servedDataset } from '@test/served-dataset';

import { ApiError } from '@/client/common/data/dataset-api';
import { memoryDatasetApi } from '@/client/common/data/dataset-api/memory';
import type { MemoryDatasetApi } from '@/client/common/data/dataset-api/memory';
import { openAppState } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import { memoryAstia } from '@/server/books/testing';
import type { AddedPhoto, PhotoRow } from '@/shared/types';

import { BOX, GROUP, PORTRAIT } from './viewer-testing';

const LONE: PhotoRow = { ...PORTRAIT, id: 12, path: 'c.jpg', people: [] };

function picture(name: string, type = 'image/jpeg') {
  return new File([name], name, { type });
}

// The server decides which files are pictures and which files the dataset has.
// The fake records its calls.
async function served<T>(
  run: (state: AppState, api: MemoryDatasetApi) => Promise<T>
) {
  const dataset = await servedDataset(
    '0 @I1@ INDI\n1 NAME Matti /Esimerkki/\n',
    memoryAstia({})
  );
  const api = memoryDatasetApi({}, { answers: dataset.api });
  try {
    return await run(openAppState(api), api);
  } finally {
    await dataset.close();
  }
}

async function add(
  { newPhotos }: AppState,
  files: File[],
  origin: string | null = null
) {
  await newPhotos.wait(files);
  await newPhotos.add(origin);
}

test('new pictures wait, and ask for the Photos again after a failed load', async () => {
  const api = memoryDatasetApi({ photos: { 12: LONE } });
  const answer = api.photos;
  api.photos = async () => await Promise.reject(new ApiError('down'));
  const { photos, newPhotos } = openAppState(api);
  await photos.loaded();
  expect(photos.all.get()).toBe('failed');
  api.photos = answer;
  const files = [picture('a.jpg')];
  await newPhotos.wait(files);
  expect(newPhotos.waiting.get()).toEqual({ files, origin: '' });
  expect(photos.all.get()).toEqual([LONE]);
  newPhotos.stopWaiting();
  expect(newPhotos.waiting.get()).toBeNull();
  // A stop during the load drops the pictures too.
  const late = newPhotos.wait(files);
  newPhotos.stopWaiting();
  await late;
  expect(newPhotos.waiting.get()).toBeNull();
});

test("says why one wasn't added, and adds the rest", async () => {
  await served(async (state) => {
    const { newPhotos, photoViewer } = state;
    await add(state, [
      picture('kirje.pdf', 'application/pdf'),
      picture('a.jpg')
    ]);
    expect(photoViewer.opened.get()).not.toBeNull();
    expect(newPhotos.refused.get()).toEqual(["kirje.pdf isn't a picture"]);
    newPhotos.dismiss();
    expect(newPhotos.refused.get()).toEqual([]);
  });
});

test('adds the pictures with one Origin, lists them and shows the first', async () => {
  await served(async (state, api) => {
    const { newPhotos, photos, photoViewer } = state;
    await newPhotos.wait([picture('a.jpg'), picture('b.jpg')]);
    const going = newPhotos.add('Sedän kuvat');
    expect(newPhotos.waiting.get()).toBeNull();
    expect(newPhotos.adding.get()).toEqual({ done: 0, of: 2 });
    expect(newPhotos.canTake()).toBe(false);
    await going;
    expect(newPhotos.adding.get()).toBeNull();
    expect(newPhotos.canTake()).toBe(true);
    expect(api.inputsOf('setOrigin')).toMatchObject([
      { photoIds: [expect.any(Number), expect.any(Number)] }
    ]);
    await photos.refresh();
    const [first, second] = photos.shown();
    expect([first?.origin, second?.origin]).toEqual([
      'Sedän kuvat',
      'Sedän kuvat'
    ]);
    expect(photoViewer.opened.get()?.id).toBe(first!.id);
  });
});

test('shows the Photo that the dataset has already', async () => {
  await served(async (state) => {
    await add(state, [picture('c.jpg')]);
    const first = state.photoViewer.opened.get();
    state.photoViewer.close();
    await add(state, [picture('c.jpg')]);
    expect(state.photoViewer.opened.get()?.id).toBe(first!.id);
  });
});

test('new Photos start with the Origin of the filter, else the last one', async () => {
  // The Photos are in the order of the Timeline, not of their add.
  const { photos, newPhotos } = openAppState(
    memoryDatasetApi({
      photos: {
        3: { ...LONE, id: 3, origin: 'Sedän kuvat' },
        4: { ...LONE, id: 4 },
        1: { ...LONE, id: 1, origin: 'Albumi' }
      }
    })
  );
  async function first() {
    await newPhotos.wait([picture('a.jpg')]);
    return newPhotos.waiting.get()?.origin;
  }
  expect(await first()).toBe('Sedän kuvat');
  photos.setFilter({ origin: 'Albumi' });
  expect(await first()).toBe('Albumi');
  photos.setFilter({ origin: null });
  expect(await first()).toBe('');
});

// Opens a Photo and starts an add. The add ends at `finish`.
async function slowAdd() {
  const api = memoryDatasetApi({ photos: { 11: GROUP, 12: LONE } });
  const answer = Promise.withResolvers<AddedPhoto>();
  api.addPhoto = async () => await answer.promise;
  const state = openAppState(api);
  state.chart.openPhoto(GROUP, 'all');
  await state.newPhotos.wait([picture('c.jpg')]);
  const going = state.newPhotos.add(null);
  return {
    ...{ api, state },
    finish: async () => {
      answer.resolve({ photo: LONE, already: false });
      await going;
      return state.photoViewer.opened.get()?.id;
    }
  };
}

test('an add shows its Photo in place of a Photo with no pending change', async () => {
  const { finish } = await slowAdd();
  expect(await finish()).toBe(LONE.id);
});

test('an add keeps a Tag that the person places during it', async () => {
  const { state, finish } = await slowAdd();
  state.photoViewer.tagFor(3, BOX);
  expect(await finish()).toBe(GROUP.id);
  expect(state.photoViewer.mode.get()).toMatchObject({ kind: 'tagging' });
  expect(state.newPhotos.adding.get()).toBeNull();
  // The pending Tag also refuses more pictures.
  expect(state.newPhotos.canTake()).toBe(false);
  await state.newPhotos.wait([picture('d.jpg')]);
  expect(state.newPhotos.waiting.get()).toBeNull();
});

test('an add keeps the open form of the details on its Photo', async () => {
  const { api, state, finish } = await slowAdd();
  state.photoViewer.askDetails();
  expect(await finish()).toBe(GROUP.id);
  const described: number[] = [];
  api.describePhoto = async ({ photoId, title }) => {
    described.push(photoId);
    return await Promise.resolve({ ...GROUP, title });
  };
  await state.photoViewer.describe({
    ...{ title: 'Kesäjuhla', description: null, date: '', place: null },
    origin: null
  });
  expect(described).toEqual([GROUP.id]);
  expect(state.photoViewer.opened.get()?.title).toBe('Kesäjuhla');
  // The form closes itself, so a refused Origin can still show in it.
  expect(state.photoViewer.mode.get()).toEqual({ kind: 'describing' });
});
