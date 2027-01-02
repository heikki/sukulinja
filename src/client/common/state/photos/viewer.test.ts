import { expect, test } from 'bun:test';

import { ApiError } from '@/client/common/data/dataset-api';
import type { DatasetApi } from '@/client/common/data/dataset-api';
import { memoryDatasetApi } from '@/client/common/data/dataset-api/memory';
import { openSelected } from '@/client/common/state/people/selected';
import type { PhotoRow } from '@/shared/types';

import { openPhotos } from '.';
import { openPhotoViewer } from './viewer';
import {
  BOX,
  GROUP,
  opened,
  pendingOf,
  person,
  PORTRAIT,
  removingOf
} from './viewer-testing';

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
  await expect(photos.save()).rejects.toThrow('photo not found');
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

test('a new state of the shown Photo keeps the mode, unless its people change', async () => {
  const photos = await opened();
  photos.open(GROUP);
  photos.tagFor(2, BOX);
  const titled = { ...GROUP, title: 'Kesä' };
  photos.changed([PORTRAIT, titled]);
  expect(photos.opened.get()).toBe(titled);
  expect(pendingOf(photos)?.personId).toBe(2);
  const fewer = { ...GROUP, people: [{ personId: 1, box: BOX }] };
  photos.changed([fewer]);
  expect(photos.opened.get()).toBe(fewer);
  expect(photos.mode.get()).toBeNull();
});

test('with the filter for no people, a tagged Photo keeps the steps among them', async () => {
  const [a, b] = [20, 21].map((id) => ({ ...PORTRAIT, id, people: [] }));
  const api = memoryDatasetApi({ photos: { 10: PORTRAIT, 20: a!, 21: b! } });
  const all = openPhotos(api);
  await all.loaded();
  all.setFilter({ noPeople: true });
  const viewer = openPhotoViewer(api, openSelected(api), all);
  viewer.open(a!, 'all');
  // A tag gives the Photo a person, in the list too.
  const tagged = { ...a!, people: GROUP.people };
  api.photos = async () => await Promise.resolve([PORTRAIT, tagged, b!]);
  await all.refresh();
  viewer.changed([tagged]);
  expect(viewer.among().map((p) => p.id)).toEqual([20, 21]);
  // Another Photo with people steps through all of them.
  viewer.open(PORTRAIT, 'all');
  expect(viewer.among().map((p) => p.id)).toEqual([10, 20, 21]);
});

// Opens the Photo `b` of three Photos of person 1, from the panel.
async function inMiddle() {
  const [a, b, c] = [20, 21, 22].map((id) => ({ ...PORTRAIT, id }));
  const api = memoryDatasetApi({
    details: { 1: person(1, [a!, b!, c!]) },
    photos: { 20: a!, 21: b!, 22: c! }
  });
  const selected = openSelected(api, { grace: 0 });
  await selected.select(1);
  const viewer = openPhotoViewer(api, selected, openPhotos(api));
  viewer.open(b!);
  // The Selected person is no longer on the Photo.
  const left = { ...b!, people: [] };
  api.person = async () => await Promise.resolve(person(1, [a!, c!]));
  await selected.refresh();
  viewer.changed([left]);
  return { api, viewer };
}

test('a Photo that the Selected person leaves keeps its place in the steps', async () => {
  const { viewer } = await inMiddle();
  expect(viewer.among().map((p) => p.id)).toEqual([20, 21, 22]);
  viewer.step(1);
  expect(viewer.opened.get()?.id).toBe(22);
  viewer.step(-1);
  expect(viewer.opened.get()?.id).toBe(20);
});

test('a delete of a Photo that the Selected person left shows the next one', async () => {
  const { viewer } = await inMiddle();
  viewer.askDelete();
  await viewer.save();
  expect(viewer.opened.get()?.id).toBe(22);
});

// Opens the second of three Photos of the Origin A, and gives it the Origin B.
async function newOrigin() {
  const [a, b, c] = [20, 21, 22].map((id) => ({
    ...PORTRAIT,
    id,
    origin: 'A'
  }));
  const moved = { ...b!, origin: 'B' };
  const api = memoryDatasetApi({
    photos: { 10: PORTRAIT, 20: a!, 21: b!, 22: c! }
  });
  api.origins = async () => await Promise.resolve(['A', 'B']);
  const all = openPhotos(api);
  await all.loaded();
  all.setFilter({ origin: 'A' });
  const viewer = openPhotoViewer(api, openSelected(api), all);
  viewer.open(b!, 'all');
  async function come(rows: PhotoRow[]) {
    api.photos = async () => await Promise.resolve(rows);
    await all.refresh();
    viewer.changed(rows);
  }
  await come([PORTRAIT, a!, moved, c!]);
  function ids() {
    return viewer.among().map((p) => p.id);
  }
  return { a: a!, moved, c: c!, all, viewer, come, ids };
}

test('a Photo that gets a new Origin keeps the steps in the old Origin', async () => {
  const { all, viewer, ids, moved } = await newOrigin();
  expect(ids()).toEqual([20, 21, 22]);
  all.setFilter({ origin: 'A' });
  expect(ids()).toEqual([20, 21, 22]);
  // The filter does not list the Photo at a new open.
  viewer.close();
  viewer.open(moved, 'all');
  expect(ids()).toEqual([10, 20, 21, 22]);
});

test('another filter that does not list the Photo steps through all Photos', async () => {
  const { all, ids } = await newOrigin();
  all.setFilter({ noPeople: true });
  expect(ids()).toEqual([10, 20, 21, 22]);
});

test('a Photo that left the filter follows the Timeline', async () => {
  const { a, moved, c, come, ids } = await newOrigin();
  await come([PORTRAIT, moved, c, a]);
  expect(ids()).toEqual([21, 22, 20]);
});

test('the form of the details stays open when an earlier write ends', async () => {
  const answer = Promise.withResolvers<PhotoRow>();
  const api = memoryDatasetApi({ photos: { 11: GROUP } });
  api.relate = async () => await answer.promise;
  const selected = openSelected(api, { grace: 0 });
  const photos = openPhotoViewer(api, selected, openPhotos(api));
  photos.open(GROUP, 'all');
  const first = photos.relate(3);
  photos.askDetails();
  const related = [...GROUP.people, { personId: 3, box: null }];
  answer.resolve({ ...GROUP, people: related });
  await first;
  expect(photos.mode.get()).toEqual({ kind: 'describing' });
  expect(photos.opened.get()?.people).toHaveLength(3);
  // The reread after the write gives the Photo again.
  photos.changed([GROUP]);
  expect(photos.mode.get()).toEqual({ kind: 'describing' });
  photos.cancel();
  expect(photos.mode.get()).toBeNull();

  // A refusal waits until the form closes.
  api.relate = async () => {
    await Bun.sleep(0);
    throw new ApiError('No.');
  };
  const second = photos.relate(3);
  photos.askDetails();
  await second;
  expect(photos.mode.get()).toEqual({ kind: 'describing' });
  photos.cancel();
  expect(photos.mode.get()).toMatchObject({ kind: 'refused', reason: 'No.' });
  photos.cancel();
  expect(photos.mode.get()).toBeNull();
});
