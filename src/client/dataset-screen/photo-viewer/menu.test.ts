import { expect, test } from 'bun:test';

import { memoryDatasetApi } from '@/client/common/data/dataset-api/memory';
import { openSelected } from '@/client/common/state/people/selected';
import { openPhotos } from '@/client/common/state/photos';
import { openPhotoViewer } from '@/client/common/state/photos/viewer';

import { photoItems } from './menu';

const BOX = { left: 1, top: 2, width: 3, height: 4 };

function viewer() {
  const api = memoryDatasetApi({});
  const photos = openPhotoViewer(api, openSelected(api), openPhotos(api));
  photos.open({
    id: 11,
    path: 'b.jpg',
    people: [{ personId: 3, box: BOX }],
    origin: null,
    title: null,
    description: null,
    date: null,
    place: null
  });
  return photos;
}

function labels(
  photos: ReturnType<typeof viewer>,
  where: {
    onPending?: boolean;
    onBox?: number | null;
    portrait?: boolean;
    canTag?: boolean;
  }
) {
  return photoItems(
    photos,
    { onPending: false, onBox: null, portrait: false, canTag: true, ...where },
    {
      tag: () => undefined,
      relate: () => undefined,
      details: () => undefined,
      replace: () => undefined,
      remind: () => undefined
    }
  ).map((i) => i.label);
}

test('offers a new Tag on the Photo once it shows, and a Box its own', () => {
  const photos = viewer();
  expect(labels(photos, {})).toEqual([
    'Tag someone here…',
    'Add related person…',
    'Details…',
    'Replace with new version…',
    'Add reminder…',
    'Delete photo'
  ]);
  expect(labels(photos, { canTag: false })).toEqual([
    'Add related person…',
    'Details…',
    'Replace with new version…',
    'Add reminder…',
    'Delete photo'
  ]);
  expect(labels(photos, { onBox: 3 })).toEqual([
    'Use as portrait',
    'Edit',
    'Delete'
  ]);
  expect(labels(photos, { onBox: 3, portrait: true })).toEqual([
    'Edit',
    'Delete'
  ]);
});

test('with a Tag pending, only its Box offers to discard it', () => {
  const photos = viewer();
  photos.tagFor(4, BOX);
  expect(labels(photos, {})).toEqual([]);
  expect(labels(photos, { onBox: 3 })).toEqual([]);
  expect(labels(photos, { onPending: true })).toEqual(['Discard changes']);
});

test('with a new version waiting, the Photo offers nothing', async () => {
  const api = memoryDatasetApi(
    {},
    {
      answers: {
        matchPhoto: async () =>
          await Promise.resolve({
            path: 'c.jpg',
            name: 'c.jpg',
            fit: { turn: 0, scale: 1, x: 0, y: 0 },
            match: 'unsure' as const,
            people: []
          })
      }
    }
  );
  const photos = openPhotoViewer(api, openSelected(api), openPhotos(api));
  photos.open({
    id: 11,
    path: 'b.jpg',
    people: [{ personId: 3, box: BOX }],
    origin: null,
    title: null,
    description: null,
    date: null,
    place: null
  });
  await photos.replaceWith([new File(['x'], 'c.jpg')]);
  expect(labels(photos, {})).toEqual([]);
  expect(labels(photos, { onBox: 3 })).toEqual([]);
});
