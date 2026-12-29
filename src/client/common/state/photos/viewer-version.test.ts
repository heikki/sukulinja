import { expect, test } from 'bun:test';

import { ApiError } from '@/client/common/data/dataset-api';
import { memoryDatasetApi } from '@/client/common/data/dataset-api/memory';
import { openSelected } from '@/client/common/state/people/selected';
import type { PhotoMatch, PhotoRow } from '@/shared/types';

import { openPhotos } from '.';
import { openPhotoViewer } from './viewer';
import {
  BOX,
  GROUP,
  pendingOf,
  person,
  PORTRAIT,
  versionOf
} from './viewer-testing';

const NEW_FILE = new File(['x'], 'Uusi.png');
const FIT = { turn: 0, scale: 2, x: 0, y: 0 };
const BIGGER = { left: 2, top: 4, width: 6, height: 8 };

function matchOf(match: PhotoMatch['match']): PhotoMatch {
  return {
    path: 'new.png',
    name: 'Uusi.png',
    fit: FIT,
    match,
    people: [
      { personId: 1, box: BIGGER },
      { personId: 2, box: null }
    ]
  };
}

async function versioning(match: PhotoMatch['match']) {
  const replaced: PhotoRow = {
    ...GROUP,
    path: 'new.png',
    people: matchOf(match).people
  };
  const api = memoryDatasetApi(
    { details: { 1: person(1, [PORTRAIT, GROUP]) } },
    {
      answers: {
        matchPhoto: async () => await Promise.resolve(matchOf(match)),
        replacePhoto: async () => await Promise.resolve(replaced)
      }
    }
  );
  const selected = openSelected(api, { grace: 0 });
  await selected.select(1);
  const photos = openPhotoViewer(api, selected, openPhotos(api));
  photos.open(GROUP);
  return { api, photos };
}

test('a sure new version replaces the Photo at once', async () => {
  const { api, photos } = await versioning('sure');
  await photos.replaceWith([NEW_FILE]);
  expect(api.inputsOf('replacePhoto')).toEqual([
    { photoId: 11, path: 'new.png', name: 'Uusi.png', fit: FIT }
  ]);
  expect(photos.opened.get()?.path).toBe('new.png');
  expect(versionOf(photos)).toBeNull();
});

test('a new version that is not sure waits for Replace, and Cancel drops it', async () => {
  const { api, photos } = await versioning('unsure');
  await photos.replaceWith([NEW_FILE]);
  expect(versionOf(photos)).toEqual({ match: matchOf('unsure') });
  photos.step(-1);
  expect(photos.opened.get()?.id).toBe(11);
  photos.cancel();
  expect(versionOf(photos)).toBeNull();
  expect(api.inputsOf('replacePhoto')).toEqual([]);

  await photos.replaceWith([NEW_FILE]);
  await photos.save();
  expect(api.inputsOf('replacePhoto')).toHaveLength(1);
  expect(photos.opened.get()?.path).toBe('new.png');
});

test('a refused comparison shows its reason', async () => {
  const { api, photos } = await versioning('sure');
  (api as { matchPhoto: unknown }).matchPhoto = async () => {
    await Promise.resolve();
    throw new ApiError('This is the same file as the photo');
  };
  await photos.replaceWith([NEW_FILE]);
  expect(versionOf(photos)).toEqual({
    refused: 'This is the same file as the photo'
  });
});

test('the answer to a cancelled comparison is dropped', async () => {
  const { api, photos } = await versioning('sure');
  const held = Promise.withResolvers<PhotoMatch>();
  const fake = api as { matchPhoto: unknown };
  fake.matchPhoto = async () => await held.promise;
  const first = photos.replaceWith([NEW_FILE]);
  photos.cancel();
  fake.matchPhoto = async () => await Promise.resolve(matchOf('unsure'));
  await photos.replaceWith([NEW_FILE]);
  held.resolve(matchOf('sure'));
  await first;
  expect(api.inputsOf('replacePhoto')).toEqual([]);
  expect(versionOf(photos)).toEqual({ match: matchOf('unsure') });
});

test('two files at once are refused', async () => {
  const { api, photos } = await versioning('sure');
  await photos.replaceWith([NEW_FILE, NEW_FILE]);
  expect(api.inputsOf('replacePhoto')).toEqual([]);
  expect(versionOf(photos)).toEqual({ refused: '2 files, but it needs one' });
});

test('while a new version waits, no Tag, delete or other write starts', async () => {
  const { api, photos } = await versioning('unsure');
  await photos.replaceWith([NEW_FILE]);
  photos.tagFor(1, BOX);
  photos.askDelete();
  await photos.choosePortrait(1);
  expect(pendingOf(photos)).toBeNull();
  expect(photos.mode.get()?.kind === 'deleting').toBe(false);
  expect(api.inputsOf('choosePortrait')).toEqual([]);
  await photos.save();
  expect(api.inputsOf('replacePhoto')).toHaveLength(1);
});
