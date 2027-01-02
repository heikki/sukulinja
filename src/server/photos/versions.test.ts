import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { NewChange } from '@/server/changes/changes';
import { openDb } from '@/server/common/database/db';
import { storeMediaFile } from '@/server/common/database/media-files';
import type { PhotoMatch } from '@/shared/types';

import { createPhotos } from './photos';
import { pngOf, scene, shot } from './testing';
import { openPhotoVersions } from './versions';

let mediaDir = '';

beforeEach(async () => {
  mediaDir = await mkdtemp(join(tmpdir(), 'photo-versions-'));
});

afterEach(async () => {
  await rm(mediaDir, { recursive: true, force: true });
});

const world = scene(11);
// The old Photo shows the world from (20, 20), 60 by 45 units, at 4 pixels
// for each unit.
const OLD = shot(world, { x: 20, y: 20, width: 60, height: 45 }, 4);

// A Photo with a Tag of 1 in the middle, a Tag of 2 at the left edge, a
// related person 3, and a family link with a Box.
async function dataset() {
  const db = openDb(':memory:');
  const old = await storeMediaFile(pngOf(OLD), '.png', mediaDir);
  db.run(`INSERT INTO persons (id, xref) VALUES
    (1, '@I1@'), (2, '@I2@'), (3, '@I3@')`);
  db.run(
    `INSERT INTO media (id, file_path, format, original_path, title)
    VALUES (10, ?, 'image/png', 'Vanha.png', 'Hääkuva')`,
    [old]
  );
  db.run(`INSERT INTO media_links
    (id, media_id, scope_type, scope_id, crop_top, crop_left, crop_width, crop_height)
    VALUES
    (1, 10, 'person', 1, 80, 100, 40, 40),
    (2, 10, 'person', 2, 80, 0, 20, 40),
    (3, 10, 'person', 3, NULL, NULL, NULL, NULL),
    (4, 10, 'family', 1, 0, 0, 240, 180)`);
  const changes: NewChange[] = [];
  const photos = createPhotos(db);
  const versions = openPhotoVersions(db, mediaDir, photos, (c) => {
    changes.push(c);
  });
  return { db, photos, versions, changes, old };
}

async function matched(
  versions: Awaited<ReturnType<typeof dataset>>['versions'],
  bytes: Uint8Array,
  name = 'Uusi skannaus.png'
): Promise<PhotoMatch> {
  const found = await versions.match(10, name, bytes);
  if ('refused' in found) throw new Error(found.refused);
  return found;
}

test('moves the Tags onto a tighter scan at a higher resolution', async () => {
  const { versions, photos, changes, old } = await dataset();
  // The new scan starts 10 units to the right, at 8 pixels for each unit.
  const now = shot(world, { x: 30, y: 20, width: 50, height: 45 }, 8);
  const found = await matched(versions, pngOf(now));
  expect(found.match).toBe('sure');
  expect(found.fit.scale).toBeCloseTo(2, 1);
  expect(await readdir(mediaDir)).toContain(found.path);
  // The Photo does not change before the replace.
  expect(photos.photo(10)!.path).toBe(old);
  // The Tag of 2 was at the left edge, which the new scan cuts off.
  const [one, two, three] = found.people;
  expect(Math.abs(one!.box!.left - 120)).toBeLessThan(4);
  expect(Math.abs(one!.box!.top - 160)).toBeLessThan(4);
  expect(Math.abs(one!.box!.width - 80)).toBeLessThan(3);
  expect(two).toEqual({ personId: 2, box: null });
  expect(three).toEqual({ personId: 3, box: null });

  const row = await versions.replace(10, found);
  if ('refused' in row) throw new Error(row.refused);
  expect(row.path).toBe(found.path);
  expect(row.title).toBe('Hääkuva');
  expect(row.people).toEqual(found.people);
  // The old file stays.
  expect(await readdir(mediaDir)).toContain(old);
  expect(changes).toEqual([
    {
      on: { photoId: 10 },
      what: {
        kind: 'photo',
        did: 'replace',
        photo: 'Uusi skannaus.png',
        was: 'Vanha.png'
      }
    }
  ]);
});

test('moves the Box of a family link too', async () => {
  const { versions, db } = await dataset();
  const now = shot(world, { x: 20, y: 20, width: 60, height: 45 }, 8);
  const found = await matched(versions, pngOf(now));
  await versions.replace(10, found);
  const family = db
    .query<{ crop_width: number }, []>(
      `SELECT crop_width FROM media_links WHERE scope_type = 'family'`
    )
    .get();
  expect(family?.crop_width).toBe(480);
});

test('is not sure of another picture', async () => {
  const { versions } = await dataset();
  const other = shot(scene(5), { x: 0, y: 0, width: 60, height: 45 }, 4);
  const found = await matched(versions, pngOf(other));
  expect(found.match).not.toBe('sure');
});

test('refuses the same file and a file that is not a picture', async () => {
  const { versions } = await dataset();
  const same = await versions.match(10, 'x.png', pngOf(OLD));
  expect(same).toEqual({
    refused: 'This is the same file as the photo',
    missing: false
  });
  const text = await versions.match(10, 'x.txt', new Uint8Array([1]));
  expect('refused' in text).toBe(true);
});

test('refuses a replace with a file outside the media folder', async () => {
  const { versions } = await dataset();
  const fit = { turn: 0, scale: 1, x: 0, y: 0 };
  const result = await versions.replace(10, {
    path: '../old.png',
    name: 'x.png',
    fit
  });
  expect(result).toEqual({ refused: 'file not found', missing: true });
});

test('refuses the same picture with another extension', async () => {
  const { versions } = await dataset();
  const before = await readdir(mediaDir);
  const same = await versions.match(10, 'x.jpeg', pngOf(OLD));
  expect(await readdir(mediaDir)).toEqual(before);
  expect(same).toMatchObject({ refused: 'This is the same file as the photo' });
});

test('does not keep a picture that it cannot read', async () => {
  const { versions } = await dataset();
  const before = await readdir(mediaDir);
  const broken = await versions.match(10, 'rikki.jpg', new Uint8Array([1, 2]));
  expect(broken).toEqual({
    refused: "Couldn't read the picture",
    missing: false
  });
  expect(await readdir(mediaDir)).toEqual(before);
});
