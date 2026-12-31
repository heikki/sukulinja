// Tests the state of the Volume picker: its parishes, the Volumes of the shown
// parish, the Book list and the fits.

import { expect, test } from 'bun:test';

import { cannedAppApi } from '@/client/common/data/dataset-api/app-canned';
import type {
  BookSuggestion,
  ChurchBookArchive,
  ChurchBookVolume,
  ListedBook
} from '@/shared/types';

import { openVolumePicker } from './volume-picker';
import type { PickerOpen } from './volume-picker';

const juva = { archiveId: '1', title: 'Juvan seurakunnan arkisto' };
const puumala = { archiveId: '2', title: 'Puumalan seurakunnan arkisto' };
const sulkava = { archiveId: '3', title: 'Sulkavan seurakunnan arkisto' };

function volume(id: string): ChurchBookVolume {
  return {
    id,
    label: `I Aa:${id} Pää- ja rippikirjat (1790-1796)`,
    kind: 'rippi',
    years: { from: 1790, to: 1796 },
    digitized: true,
    sshy: null,
    onDisk: { images: 20, cached: 0, bytes: 0 },
    download: null,
    offloaded: null,
    next: { move: 'start', trash: null }
  };
}

function book(id: string): ListedBook {
  return {
    ...volume(id),
    archiveId: '1',
    archive: juva.title,
    cited: 0,
    added: true
  };
}

// Gives every answer that the fakes have.
async function settle() {
  await Bun.sleep(0);
}

interface Given {
  own?: ChurchBookArchive[] | 'fail';
  install?: ChurchBookArchive[];
  books?: ListedBook[];
  found?: BookSuggestion[];
}

function picker(given: Given = {}, open: Partial<PickerOpen> = {}) {
  let install = given.install ?? [juva, puumala];
  const listedCalls: string[] = [];
  const asked: string[] = [];
  const api = {
    archives: async () => {
      if (given.own === 'fail') throw new Error('Astia failed.');
      return await Promise.resolve(given.own ?? [juva]);
    },
    bookList: async () => await Promise.resolve(given.books ?? []),
    listBook: async ({ volumeId }: { volumeId: string }) =>
      await Promise.resolve([...(given.books ?? []), book(volumeId)]),
    personBooks: async ({ personId }: { personId: number }) => {
      asked.push(`books ${personId}`);
      return await Promise.resolve(given.found ?? []);
    },
    volumeChoices: async () => await Promise.resolve({ fits: [], others: [] })
  };
  const app = cannedAppApi({
    parishes: async () => await Promise.resolve(install),
    churchBooks: async ({ archiveId }) =>
      await Promise.resolve([volume(`${archiveId}a`)]),
    addParish: async () => {
      install = [...install, sulkava];
      await Promise.resolve();
    },
    removeParish: async ({ archiveId }) => {
      install = install.filter((a) => a.archiveId !== archiveId);
      await Promise.resolve();
    }
  });
  const state = openVolumePicker(
    {
      api,
      app,
      listed: () => {
        listedCalls.push('listed');
      }
    },
    { archive: () => null, citationId: null, ...open }
  );
  return { state, app, listedCalls, asked };
}

test("the install's other parishes leave out the dataset's own", async () => {
  const { state } = picker();
  await settle();
  expect(state.own.get()).toEqual([juva]);
  expect(state.others.get()).toEqual([puumala]);
});

test('the first parish opens with its Volumes', async () => {
  const { state } = picker();
  await settle();
  expect(state.parish.get()).toEqual(juva);
  expect(state.volumes.get()).toEqual([volume('1a')]);
});

test('the parish of the shown Volume opens first', async () => {
  const { state } = picker({}, { archive: () => puumala.title });
  await settle();
  expect(state.parish.get()).toEqual(puumala);
});

test("a failed list of the dataset's parishes shows all of the install", async () => {
  const { state } = picker({ own: 'fail' });
  await settle();
  expect(state.own.get()).toBe('failed');
  expect(state.others.get()).toEqual([juva, puumala]);
});

test('a pick of the shown parish asks for nothing', async () => {
  const { state, app } = picker();
  await settle();
  const before = app.calls.length;
  state.pick(juva);
  expect(app.calls.length).toBe(before);
  state.pick(puumala);
  await settle();
  expect(state.volumes.get()).toEqual([volume('2a')]);
});

test('an add marks the Volume as listed and tells the Volumes tab', async () => {
  const { state, listedCalls } = picker({ books: [book('x')] });
  await settle();
  expect([...state.listed.get()]).toEqual(['x']);
  await state.list('y', '1');
  expect([...state.listed.get()]).toEqual(['x', 'y']);
  expect(listedCalls).toEqual(['listed']);
});

test('an added parish opens', async () => {
  const { state } = picker();
  await settle();
  await state.addParish(sulkava);
  expect(state.others.get()).toEqual([puumala, sulkava]);
  expect(state.parish.get()).toEqual(sulkava);
});

test('a removed parish goes, and the first parish opens', async () => {
  const { state } = picker();
  await settle();
  state.pick(puumala);
  await state.removeParish(puumala);
  expect(state.others.get()).toEqual([]);
  expect(state.parish.get()).toEqual(juva);
});

test('the fits of a person are asked once, and go with no person', async () => {
  const { state, asked } = picker();
  state.fitsOf(7);
  expect(state.fits.get()).toEqual({ personId: 7, found: null });
  state.fitsOf(7);
  await settle();
  expect(state.fits.get()).toEqual({ personId: 7, found: [] });
  expect(asked).toEqual(['books 7']);
  state.fitsOf(null);
  expect(state.fits.get()).toBeNull();
});
