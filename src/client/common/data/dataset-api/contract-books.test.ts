// Tests the fetch adapter against the server of the app, in-process, for the
// church books of the dataset. These are its Book list and Volumes, the Volumes
// that can hold a reference, and the work of the vision model on a Volume.

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { AT, contractDataset, UNCITED, VOLUME } from '@test/contract-dataset';

import { JUVA, VOLUMES } from '@/server/books/testing';

import { ApiError, openDatasetApi } from '.';
import type { DatasetApi } from '.';
import { askedTally } from './contract-coverage';

let served: Awaited<ReturnType<typeof contractDataset>> | null = null;
let api: DatasetApi = openDatasetApi('juva');

beforeEach(async () => {
  served = await contractDataset();
  ({ api } = served);
});

// The calls to the served datasets of this file, over all its tests.
const tally = askedTally();

afterEach(async () => {
  tally.add(served);
  await served?.close();
});

// The error of the call. The call must fail. An ApiError gives its words.
async function failure(call: Promise<unknown>) {
  return await call
    .then(() => 'succeeded')
    .catch((err: unknown) => (err instanceof ApiError ? err.message : err));
}

const MODEL = 'claude-haiku-5-5' as const;

describe('the church books', () => {
  test("the archives, and how many citations each of a parish's Volumes has", async () => {
    expect(await api.archives()).toEqual([{ archiveId: JUVA, title: JUVA }]);
    expect(await api.archiveCitations({ archiveId: JUVA })).toEqual({
      [VOLUME]: 1
    });
  });

  test('the Book list and the Volumes view, a book added, and why one stays', async () => {
    expect(await api.bookList()).toMatchObject([
      { id: VOLUME, cited: 1, added: false }
    ]);
    expect((await api.volumesView()).rows).toMatchObject([
      { id: VOLUME, onList: true, cited: 1 }
    ]);
    expect(
      await api.listBook({ volumeId: VOLUME, archiveId: JUVA })
    ).toMatchObject([{ id: VOLUME, added: true }]);
    expect(await failure(api.unlistBook({ volumeId: VOLUME }))).toBe(
      'Citations here cite that book, so it stays on the list.'
    );
  });

  test('a book no source cites is added and taken off, and why not', async () => {
    expect(
      await api.listBook({ volumeId: UNCITED, archiveId: JUVA })
    ).toMatchObject([{ id: VOLUME }, { id: UNCITED, cited: 0, added: true }]);
    expect(await api.unlistBook({ volumeId: UNCITED })).toMatchObject([
      { id: VOLUME }
    ]);
    expect(await failure(api.unlistBook({ volumeId: UNCITED }))).toBe(
      "That book wasn't added to the list."
    );
    // Antrea is another parish of the install, with no Volumes here.
    const antrea = '1200716382';
    expect(
      await failure(api.listBook({ volumeId: UNCITED, archiveId: antrea }))
    ).toBe("That Volume isn't in this parish's church books.");
  });

  test('the Volumes a reference can be put in, and those a person should be in', async () => {
    expect(await api.volumeChoices({ citationId: 1 })).toMatchObject({
      fits: [{ id: VOLUME }],
      others: []
    });
    expect(await api.personBooks({ personId: 1 })).toEqual([]);
  });
});

describe("the vision model's work", () => {
  test('a search for no citation the Image has asks the model nothing', async () => {
    const tried = await api.findAllOnImage({
      citationIds: [999],
      at: AT,
      model: MODEL
    });
    expect(tried).toMatchObject({ tries: [], readings: 0 });
  });

  test('a Volume Astia lacks is no page survey', async () => {
    const asked = { volumeId: '999', volume: 'x', model: MODEL, fresh: false };
    expect(await failure(api.surveyPages(asked))).toBe(
      'Vision Match failed: no volume 999 in this Astia'
    );
  });

  test('a Volume marked as having no page numbers is refused locating, line by line', async () => {
    const at = { volumeId: VOLUME, volume: VOLUMES['juva-1'] };
    await api.markPages({ ...at, as: 'none' });
    const lines = [];
    for await (const line of api.locateVolume({ ...at, model: MODEL })) {
      lines.push(line);
    }
    expect(lines).toEqual([
      { surveying: true },
      {
        refused:
          'This Volume is marked as having no page numbers. Unmark it to change them.',
        took: null
      }
    ]);
  });
});

// This test runs last, after all other tests here.
test('asks the operations the contract test counts on it for', () => {
  expect(tally.missing('contract-books')).toEqual([]);
});
