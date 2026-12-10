import { expect, test } from 'bun:test';

import { ApiError } from '@/client/common/data/dataset-api';
import type { DatasetApi } from '@/client/common/data/dataset-api';
import { memoryDatasetApi } from '@/client/common/data/dataset-api/memory';
import { openSelected } from '@/client/common/state/people/selected';
import type { PersonDetails, PhotoMatch, PhotoRow } from '@/shared/types';

import { openPhotos } from '.';
import { openPhotoViewer } from './viewer';
import type { PhotoViewer } from './viewer';

function pendingOf(viewer: PhotoViewer) {
  const mode = viewer.mode.get();
  return mode?.kind === 'tagging' ? mode.tag : null;
}

function removingOf(viewer: PhotoViewer) {
  const mode = viewer.mode.get();
  return mode?.kind === 'removing' ? mode.personId : null;
}

function versionOf(viewer: PhotoViewer) {
  const mode = viewer.mode.get();
  return mode?.kind === 'version' ? mode.version : null;
}

const BOX = { left: 1, top: 2, width: 3, height: 4 };
const PORTRAIT: PhotoRow = {
  id: 10,
  path: 'a.jpg',
  people: [{ personId: 1, box: null }],
  origin: null,
  title: null,
  description: null,
  date: null,
  place: null
};
const GROUP: PhotoRow = {
  id: 11,
  path: 'b.jpg',
  people: [
    { personId: 1, box: BOX },
    { personId: 2, box: BOX }
  ],
  origin: null,
  title: null,
  description: null,
  date: null,
  place: null
};

function person(id: number, photos: PhotoRow[]): PersonDetails {
  return {
    id,
    name: null,
    sex: null,
    facts: [],
    marriages: [],
    notes: [],
    citations: [],
    photos
  };
}

async function opened() {
  const api = memoryDatasetApi({
    details: { 1: person(1, [PORTRAIT, GROUP]), 2: person(2, [GROUP]) }
  });
  const selected = openSelected(api, { grace: 0 });
  await selected.select(1);
  return openPhotoViewer(api, selected, openPhotos(api));
}

test("steps through the Selected person's Photos, stopping at the ends", async () => {
  const photos = await opened();
  photos.open(PORTRAIT);
  photos.step(-1);
  expect(photos.opened.get()).toBe(PORTRAIT);
  photos.step(1);
  expect(photos.opened.get()).toBe(GROUP);
  photos.step(1);
  expect(photos.opened.get()).toBe(GROUP);
});

test('opened from the Photos view, steps through every Photo', async () => {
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
  const api = memoryDatasetApi({
    details: { 1: person(1, [PORTRAIT, GROUP]) },
    photos: { 10: PORTRAIT, 11: GROUP, 12: LONE }
  });
  const selected = openSelected(api, { grace: 0 });
  await selected.select(1);
  const all = openPhotos(api);
  all.load();
  await Bun.sleep(0);
  const photos = openPhotoViewer(api, selected, all);
  photos.open(GROUP, 'all');
  expect(photos.among().map((p) => p.id)).toEqual([10, 11, 12]);
  photos.step(1);
  expect(photos.opened.get()?.id).toBe(12);
  photos.open(GROUP);
  photos.step(1);
  expect(photos.opened.get()?.id).toBe(11);
});

test('a new open of the shown Photo changes only the list of the steps', async () => {
  const photos = await opened();
  photos.open(GROUP, 'all');
  expect(photos.among().map((p) => p.id)).toEqual([]);
  photos.tagFor(2, BOX);
  photos.open(GROUP, 'person');
  expect(photos.among()).toEqual([PORTRAIT, GROUP]);
  expect(photos.opened.get()).toBe(GROUP);
  expect(pendingOf(photos)?.personId).toBe(2);
  photos.open(PORTRAIT, 'person');
  expect(pendingOf(photos)).toBeNull();
});

test('moves one row of its grid, else one Photo', async () => {
  const rows: Record<number, PhotoRow> = {};
  for (let id = 1; id <= 10; id++) {
    rows[id] = { ...PORTRAIT, id, people: [], path: `${id}.jpg` };
  }
  const api = memoryDatasetApi({ photos: rows });
  const all = openPhotos(api);
  all.load();
  await Bun.sleep(0);
  const photos = openPhotoViewer(api, openSelected(api, { grace: 0 }), all);
  photos.open(rows[2]!, 'all');
  // The grid of the person panel is not the grid of these steps.
  photos.setColumns('person', 3);
  photos.step('down');
  expect(photos.opened.get()?.id).toBe(3);
  photos.setColumns('all', 4);
  photos.step('down');
  expect(photos.opened.get()?.id).toBe(7);
  // The last row has no Photo under the 7th, so the move stops at the end.
  photos.step('down');
  expect(photos.opened.get()?.id).toBe(10);
  photos.step('up');
  expect(photos.opened.get()?.id).toBe(6);
  photos.setColumns('all', null);
  photos.step('up');
  expect(photos.opened.get()?.id).toBe(5);
});

test('moves ten Photos, or to the first or the last Photo', async () => {
  const rows: Record<number, PhotoRow> = {};
  for (let id = 1; id <= 25; id++) {
    rows[id] = { ...PORTRAIT, id, people: [], path: `${id}.jpg` };
  }
  const api = memoryDatasetApi({ photos: rows });
  const all = openPhotos(api);
  all.load();
  await Bun.sleep(0);
  const photos = openPhotoViewer(api, openSelected(api, { grace: 0 }), all);
  photos.open(rows[3]!, 'all');
  photos.step(10);
  expect(photos.opened.get()?.id).toBe(13);
  photos.step(-10);
  expect(photos.opened.get()?.id).toBe(3);
  photos.step(-10);
  expect(photos.opened.get()?.id).toBe(1);
  photos.step('last');
  expect(photos.opened.get()?.id).toBe(25);
  photos.step(-10);
  photos.step(10);
  expect(photos.opened.get()?.id).toBe(25);
  photos.step('first');
  expect(photos.opened.get()?.id).toBe(1);
});

test('stays open for someone in the Photo, and closes for anyone else', async () => {
  const photos = await opened();
  photos.open(GROUP);
  photos.selected(2);
  expect(photos.opened.get()).toBe(GROUP);
  photos.selected(3);
  expect(photos.opened.get()).toBeNull();
});

// The answers of the app for Tags in the group photo. It answers with the new
// Photo. It refuses any other Photo.
function groupTags(): Partial<DatasetApi> {
  const shown = structuredClone(GROUP);
  function photo(photoId: number) {
    if (photoId !== shown.id) throw new ApiError('photo not found');
    return shown;
  }
  return {
    tag: async ({ photoId, personId, box }) => {
      const had = photo(photoId).people.find((p) => p.personId === personId);
      const tag = { personId, box };
      shown.people =
        had === undefined
          ? [...shown.people, tag]
          : shown.people.map((p) => (p === had ? tag : p));
      return await Promise.resolve(structuredClone(shown));
    },
    untag: async ({ photoId, personId }) => {
      photo(photoId).people = shown.people.filter(
        (p) => p.personId !== personId
      );
      return await Promise.resolve(structuredClone(shown));
    },
    choosePortrait: async ({ photoId }) =>
      await Promise.resolve(structuredClone(photo(photoId))),
    relate: async ({ photoId, personId }) => {
      const people = photo(photoId).people;
      shown.people = [...people, { personId, box: null }];
      return await Promise.resolve(structuredClone(shown));
    },
    unrelate: async ({ photoId, personId }) => {
      const people = photo(photoId).people;
      shown.people = people.filter((p) => p.personId !== personId);
      return await Promise.resolve(structuredClone(shown));
    }
  };
}

// The viewer on the group photo, over a dataset that accepts Tags in it.
async function tagging() {
  const group = structuredClone(GROUP);
  const api = memoryDatasetApi(
    {
      details: { 1: person(1, [PORTRAIT, group]), 2: person(2, [group]) },
      photos: { 11: structuredClone(group) }
    },
    { answers: groupTags() }
  );
  const selected = openSelected(api, { grace: 0 });
  await selected.select(1);
  const all = openPhotos(api);
  all.load();
  const photos = openPhotoViewer(api, selected, all);
  photos.open(group);
  return { api, photos, all };
}

const MOVED = { left: 5, top: 6, width: 7, height: 8 };

test('tags someone: the Box pending, then saved, and the Photo as saved', async () => {
  const { api, photos } = await tagging();
  photos.tagFor(3, BOX);
  photos.setBox(MOVED);
  expect(pendingOf(photos)).toEqual({
    personId: 3,
    box: MOVED,
    moving: false
  });
  photos.step(-1);
  expect(photos.opened.get()?.id).toBe(11);
  await photos.save();
  expect(api.inputsOf('tag')).toEqual([
    { photoId: 11, personId: 3, box: MOVED }
  ]);
  expect(pendingOf(photos)).toBeNull();
  expect(photos.opened.get()?.people.at(-1)).toEqual({
    personId: 3,
    box: MOVED
  });
});

test("edits someone's Tag, the app's or the import's", async () => {
  const { photos } = await tagging();
  photos.tagFor(3, MOVED);
  await photos.save();
  photos.edit(3);
  expect(pendingOf(photos)).toEqual({
    personId: 3,
    box: MOVED,
    moving: true
  });
  photos.edit(2);
  expect(pendingOf(photos)).toEqual({ personId: 2, box: BOX, moving: true });
  photos.setBox(MOVED);
  await photos.save();
  expect(photos.opened.get()?.people[1]).toEqual({
    personId: 2,
    box: MOVED
  });
  photos.edit(2);
  photos.cancel();
  expect(pendingOf(photos)).toBeNull();
});

test('takes back a Tag once confirmed', async () => {
  const { api, photos } = await tagging();
  photos.tagFor(3, BOX);
  await photos.save();
  photos.untag(4);
  expect(removingOf(photos)).toBeNull();
  photos.untag(3);
  expect(removingOf(photos)).toBe(3);
  await photos.save();
  expect(api.inputsOf('untag')).toEqual([{ photoId: 11, personId: 3 }]);
  expect(removingOf(photos)).toBeNull();
  expect(photos.opened.get()?.people.map((p) => p.personId)).toEqual([1, 2]);
});

test("a refused Tag stays pending, with the app's words", async () => {
  const { photos } = await tagging();
  photos.open({ ...GROUP, id: 99 });
  photos.tagFor(2, BOX);
  expect(photos.save()).rejects.toThrow('photo not found');
  await Promise.resolve();
  expect(pendingOf(photos)?.personId).toBe(2);
});

test('chooses the Photo as a tagged person’s portrait, and says why not when refused', async () => {
  const { api, photos } = await tagging();
  await photos.choosePortrait(4);
  expect(api.inputsOf('choosePortrait')).toEqual([]);
  await photos.choosePortrait(2);
  expect(api.inputsOf('choosePortrait')).toEqual([
    { photoId: 11, personId: 2 }
  ]);
  expect(photos.mode.get()).toBeNull();

  photos.open({ ...GROUP, id: 99 });
  await photos.choosePortrait(2);
  expect(photos.mode.get()).toEqual({
    kind: 'refused',
    action: 'portrait',
    reason: 'photo not found'
  });
  photos.cancel();
  expect(photos.mode.get()).toBeNull();
});

test('adds a related person and removes them, each at once', async () => {
  const { photos } = await tagging();
  await photos.relate(5);
  expect(photos.opened.get()?.people.at(-1)).toEqual({
    personId: 5,
    box: null
  });
  await photos.unrelate(5);
  expect(photos.opened.get()?.people.map((p) => p.personId)).not.toContain(5);

  photos.open({ ...GROUP, id: 99 });
  await photos.relate(5);
  expect(photos.mode.get()).toEqual({
    kind: 'refused',
    action: 'relate',
    reason: 'photo not found'
  });
  await photos.unrelate(5);
  expect(photos.mode.get()).toEqual({
    kind: 'refused',
    action: 'unrelate',
    reason: 'photo not found'
  });
});

test('a refusal lets the next action start, and a busy viewer starts none', async () => {
  const { photos } = await tagging();
  photos.open({ ...GROUP, id: 99 });
  await photos.relate(5);
  photos.untag(2);
  expect(removingOf(photos)).toBe(2);
  photos.tagFor(3, BOX);
  photos.askDelete();
  await photos.relate(5);
  expect(removingOf(photos)).toBe(2);
  photos.cancel();
  photos.askDelete();
  photos.untag(2);
  photos.step(1);
  expect(photos.mode.get()).toEqual({ kind: 'deleting' });
  expect(photos.opened.get()?.id).toBe(99);
});

async function deleting() {
  const api = memoryDatasetApi({
    details: { 1: person(1, [PORTRAIT, GROUP]) },
    photos: { 10: structuredClone(PORTRAIT), 11: structuredClone(GROUP) }
  });
  const selected = openSelected(api, { grace: 0 });
  await selected.select(1);
  const photos = openPhotoViewer(api, selected, openPhotos(api));
  return { api, photos };
}

test('deletes the Photo once asked, and shows the next one', async () => {
  const { api, photos } = await deleting();
  photos.open(PORTRAIT);
  photos.askDelete();
  expect(photos.mode.get()?.kind === 'deleting').toBe(true);
  photos.step(1);
  expect(photos.opened.get()).toBe(PORTRAIT);
  await photos.save();
  expect(api.inputsOf('deletePhoto')).toEqual([{ photoId: 10 }]);
  expect(photos.opened.get()).toBe(GROUP);
  expect(photos.mode.get()?.kind === 'deleting').toBe(false);
});

test('the last Photo deleted shows the one before, the only one closes', async () => {
  const { photos } = await deleting();
  photos.open(GROUP);
  photos.askDelete();
  await photos.save();
  expect(photos.opened.get()).toBe(PORTRAIT);
  photos.open(PORTRAIT, 'all');
  photos.askDelete();
  await photos.save();
  expect(photos.opened.get()).toBeNull();
});

test('a deletion asked is dropped by Cancel, and not asked while tagging', async () => {
  const { api, photos } = await deleting();
  photos.open(GROUP);
  photos.askDelete();
  photos.cancel();
  await photos.save();
  expect(api.inputsOf('deletePhoto')).toEqual([]);
  photos.tagFor(2, BOX);
  photos.askDelete();
  expect(photos.mode.get()?.kind === 'deleting').toBe(false);
});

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
  await photos.replaceWith(NEW_FILE);
  expect(api.inputsOf('replacePhoto')).toEqual([
    { photoId: 11, path: 'new.png', name: 'Uusi.png', fit: FIT }
  ]);
  expect(photos.opened.get()?.path).toBe('new.png');
  expect(versionOf(photos)).toBeNull();
});

test('a new version that is not sure waits for Replace, and Cancel drops it', async () => {
  const { api, photos } = await versioning('unsure');
  await photos.replaceWith(NEW_FILE);
  expect(versionOf(photos)).toEqual({ match: matchOf('unsure') });
  photos.step(-1);
  expect(photos.opened.get()?.id).toBe(11);
  photos.cancel();
  expect(versionOf(photos)).toBeNull();
  expect(api.inputsOf('replacePhoto')).toEqual([]);

  await photos.replaceWith(NEW_FILE);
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
  await photos.replaceWith(NEW_FILE);
  expect(versionOf(photos)).toEqual({
    refused: 'This is the same file as the photo'
  });
});

test('the answer to a cancelled comparison is dropped', async () => {
  const { api, photos } = await versioning('sure');
  const held = Promise.withResolvers<PhotoMatch>();
  const fake = api as { matchPhoto: unknown };
  fake.matchPhoto = async () => await held.promise;
  const first = photos.replaceWith(NEW_FILE);
  photos.cancel();
  fake.matchPhoto = async () => await Promise.resolve(matchOf('unsure'));
  await photos.replaceWith(NEW_FILE);
  held.resolve(matchOf('sure'));
  await first;
  expect(api.inputsOf('replacePhoto')).toEqual([]);
  expect(versionOf(photos)).toEqual({ match: matchOf('unsure') });
});

test('while a new version waits, no Tag, delete or other write starts', async () => {
  const { api, photos } = await versioning('unsure');
  await photos.replaceWith(NEW_FILE);
  photos.tagFor(1, BOX);
  photos.askDelete();
  await photos.choosePortrait(1);
  expect(pendingOf(photos)).toBeNull();
  expect(photos.mode.get()?.kind === 'deleting').toBe(false);
  expect(api.inputsOf('choosePortrait')).toEqual([]);
  await photos.save();
  expect(api.inputsOf('replacePhoto')).toHaveLength(1);
});

test('a new state of the shown Photo from another place keeps the mode', async () => {
  const photos = await opened();
  photos.open(GROUP);
  photos.tagFor(2, BOX);
  const titled = { ...GROUP, title: 'Kesä' };
  photos.changed([PORTRAIT, titled]);
  expect(photos.opened.get()).toBe(titled);
  expect(pendingOf(photos)?.personId).toBe(2);
});
