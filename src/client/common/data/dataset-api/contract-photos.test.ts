// Tests a related person on a Photo (ADR-0046), as the server of the app adds
// and removes them.

import { afterEach, beforeEach, expect, test } from 'bun:test';

import { contractDataset } from '@test/contract-dataset';

import type { DatasetApi } from '.';
import { askedTally } from './contract-coverage';

let served: Awaited<ReturnType<typeof contractDataset>> | null = null;
let api: DatasetApi | null = null;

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

test('a related person added to a Photo with no Box, and removed', async () => {
  const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'Talo.jpg', {
    type: 'image/jpeg'
  });
  const { photo } = await api!.addPhoto(file);
  const at = { photoId: photo.id, personId: 2 };
  expect((await api!.relate(at)).people).toEqual([{ personId: 2, box: null }]);
  expect((await api!.unrelate(at)).people).toEqual([]);
  expect((await api!.changes()).map((c) => c.what.kind)).toEqual([
    'unrelate',
    'relate',
    'photo'
  ]);
});

// This test runs last, after all other tests here.
test('asks the operations the contract test counts on it for', () => {
  expect(tally.missing('contract-photos')).toEqual([]);
});
