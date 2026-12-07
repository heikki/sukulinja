// Tests a related person on a Photo (ADR-0046), and the date of a Photo and
// its place on the Timeline (ADR-0047), as the server of the app writes them.

import { afterEach, beforeEach, expect, test } from 'bun:test';

import { contractDataset } from '@test/contract-dataset';

import { ApiError } from '.';
import type { DatasetApi } from '.';
import { askedTally } from './contract-coverage';

let served: Awaited<ReturnType<typeof contractDataset>> | null = null;
let api: DatasetApi | null = null;

beforeEach(async () => {
  served = await contractDataset();
  ({ api } = served);
});

// The message of a refusal.
async function failure(call: Promise<unknown>) {
  return await call
    .then(() => 'succeeded')
    .catch((err: unknown) => (err instanceof ApiError ? err.message : err));
}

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

test('a date moves a Photo on the Timeline, and a move by hand keeps to the dates', async () => {
  function file(name: string) {
    return new File([new Uint8Array([0xff, 0xd8, 0xff, name.length])], name, {
      type: 'image/jpeg'
    });
  }
  const a = (await api!.addPhoto(file('a.jpg'))).photo.id;
  const b = (await api!.addPhoto(file('bb.jpg'))).photo.id;
  const details = { title: null, description: null, place: null };
  const dated = await api!.describePhoto({
    photoId: b,
    ...details,
    date: 'n. 1937',
    place: ' Haukivuori '
  });
  expect(dated).toMatchObject({ date: 'ABT 1937', place: 'Haukivuori' });
  await api!.describePhoto({ photoId: a, ...details, date: '1950' });
  expect((await api!.photos()).map((p) => p.id)).toEqual([b, a]);
  expect(await failure(api!.movePhoto({ photoId: a, before: b }))).toBe(
    'The date of the photo does not allow that place.'
  );
  await api!.describePhoto({ photoId: a, ...details, date: '' });
  const moved = await api!.movePhoto({ photoId: a, before: b });
  expect(moved.map((p) => p.id)).toEqual([a, b]);
  expect(
    await failure(api!.describePhoto({ photoId: a, ...details, date: 'x' }))
  ).toMatch(/^Write the date like this/u);
});

test('the title and the description of a Photo set and cleared', async () => {
  const NO_DATE = { date: '', place: null };
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff]);
  const file = new File([jpeg], 'Sauna.jpg', { type: 'image/jpeg' });
  const photoId = (await api!.addPhoto(file)).photo.id;
  const [title, description] = ['Sauna kesällä 1950', 'Mummolan rantasauna.'];
  expect(
    await api!.describePhoto({
      photoId,
      title: ' Sauna  kesällä\n1950 ',
      description: ` ${description} \n`,
      ...NO_DATE
    })
  ).toMatchObject({ id: photoId, title, description });
  const cleared = { photoId, title: '', description: '  ', ...NO_DATE };
  const none = { title: null, description: null };
  expect(await api!.describePhoto(cleared)).toMatchObject(none);
  const gone = { photoId: 999, title: 'X', description: null, ...NO_DATE };
  expect(await failure(api!.describePhoto(gone))).toBe(
    'That photo no longer exists.'
  );
  expect((await api!.changes()).map((c) => c.what)).toMatchObject([
    { kind: 'photo', did: 'description', was: description, now: null },
    { kind: 'photo', did: 'title', was: title, now: null },
    { kind: 'photo', did: 'description', was: null, now: description },
    { kind: 'photo', did: 'title', was: null, now: title },
    { kind: 'photo', did: 'add', photo: 'Sauna.jpg' }
  ]);
});

// This test runs last, after all other tests here.
test('asks the operations the contract test counts on it for', () => {
  expect(tally.missing('contract-photos')).toEqual([]);
});
