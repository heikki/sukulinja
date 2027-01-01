import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readdir, rename, rm, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { NoImageError } from '@/server/books/astia/astia';
import type { Astia } from '@/server/books/astia/astia';
import { memoryAstia } from '@/server/books/astia/memory-astia';

import { capChoices, openCache } from './cache';
import type { Cache } from './cache';

const IMAGES = 10;
const IMAGE_BYTES = 1000;
const GB = 1024 ** 3;

let dir = '';
// The file ids in the order of the requests to Astia.
let fetched: string[] = [];
// While this is set, Astia holds every image until it resolves.
let hold: PromiseWithResolvers<void> | null = null;

// The Volumes 101–106 and 109, with ten Images each. Astia gives each file with
// IMAGE_BYTES bytes after the hold ends.
const listed = memoryAstia({
  '1': {
    volumes: ['101', '102', '103', '104', '105', '106', '109'].map((id) => ({
      id,
      label: `Volume ${id}`,
      images: IMAGES
    }))
  }
});
const astia: Astia = {
  ...listed,
  async imageBytes(_volumeId, fileId) {
    fetched.push(fileId);
    await hold?.promise;
    return new Uint8Array(IMAGE_BYTES).fill(0xff);
  }
};

// Each test opens a new cache on its folder.
let cache: Cache = openCache({ astia, root: dir });

async function open(
  volumeId: string,
  image: number,
  signal = new AbortController().signal
) {
  return await cache.image({ volumeId, image }, 'full', signal);
}

async function thumb(volumeId: string, image: number) {
  return await cache.image(
    { volumeId, image },
    'thumb',
    new AbortController().signal
  );
}

async function until(done: () => boolean) {
  while (!done()) await Bun.sleep(1);
}

// Settles to 'left' when the caller stopped the request.
async function outcome(request: Promise<string | null>) {
  return await request.catch(() => 'left');
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'storage-cache-'));
  cache = openCache({ astia, root: dir });
  fetched = [];
  hold = null;
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

test('fetches an Image once, then serves it from the cache', async () => {
  const path = await open('101', 3);
  expect(Bun.file(path!).size).toBe(IMAGE_BYTES);
  expect(await open('101', 3)).toBe(path);
  await thumb('101', 3);
  expect(fetched).toEqual(['101-f3', '101-t3']);
});

test("keeps a Volume's Images in its own folder, thumbnails beside", async () => {
  await open('101', 3);
  await thumb('101', 3);
  await open('102', 1);
  const images = join(dir, '.astia-images');
  expect((await readdir(images)).toSorted()).toEqual(['101', '102']);
  expect((await readdir(join(images, '101'))).toSorted()).toEqual([
    '101-f3.jpg',
    '101-t3.jpg'
  ]);
});

test('gives two Volumes their own file of the same Image', async () => {
  const same: Astia = {
    ...astia,
    volumeImages: async () => await Promise.resolve(['sshy-1-1'])
  };
  cache = openCache({ astia: same, root: dir });
  const paths = await Promise.all([open('101', 1), open('102', 1)]);
  const there = await Promise.all(
    paths.map(async (path) => await Bun.file(path!).exists())
  );
  expect(there).toEqual([true, true]);
  expect(new Set(paths).size).toBe(2);
});

test('has no Image outside the Volume', async () => {
  expect(await open('102', 0)).toBeNull();
  expect(await open('102', IMAGES + 1)).toBeNull();
  expect(fetched).toEqual([]);
});

test('fetches the latest request first', async () => {
  await open('103', 9);
  hold = Promise.withResolvers();
  const first = open('103', 1);
  await until(() => fetched.length === 2);
  // Each request first looks in the cache on disk. Image 5 must reach the queue
  // before Image 6.
  const five = open('103', 5);
  await Bun.sleep(50);
  const six = open('103', 6);
  await Bun.sleep(50);
  hold.resolve();
  await Promise.all([first, five, six]);
  expect(fetched).toEqual(['103-f9', '103-f1', '103-f6', '103-f5']);
});

test("a thumbnail doesn't wait behind full Images", async () => {
  await open('104', 9);
  hold = Promise.withResolvers();
  const first = open('104', 1);
  await until(() => fetched.length === 2);
  const second = open('104', 2);
  const small = thumb('104', 2);
  await until(() => fetched.length === 3);
  expect(fetched).toEqual(['104-f9', '104-f1', '104-t2']);
  hold.resolve();
  await Promise.all([first, second, small]);
  expect(fetched).toEqual(['104-f9', '104-f1', '104-t2', '104-f2']);
});

test('drops a queued request whose client has gone', async () => {
  await open('104', 9);
  hold = Promise.withResolvers();
  const first = open('104', 1);
  await until(() => fetched.length === 2);
  const leaving = new AbortController();
  const five = open('104', 5, leaving.signal);
  await Bun.sleep(10);
  leaving.abort();
  expect(await outcome(five)).toBe('left');
  hold.resolve();
  await first;
  await Bun.sleep(10);
  expect(fetched).toEqual(['104-f9', '104-f1']);
});

test('keeps a request another client still waits for', async () => {
  await open('105', 9);
  hold = Promise.withResolvers();
  const first = open('105', 1);
  await until(() => fetched.length === 2);
  const leaving = new AbortController();
  const five = open('105', 5, leaving.signal);
  const staying = open('105', 5);
  await Bun.sleep(10);
  leaving.abort();
  expect(await outcome(five)).toBe('left');
  hold.resolve();
  await Promise.all([first, staying]);
  expect(fetched).toEqual(['105-f9', '105-f1', '105-f5']);
});

test('drops the least recently viewed Images past the cap', async () => {
  await cache.setCap(2.5 * IMAGE_BYTES);
  await open('106', 1);
  await Bun.sleep(5);
  await open('106', 2);
  await Bun.sleep(5);
  await open('106', 1);
  await Bun.sleep(5);
  await open('106', 3);
  const cached = await readdir(join(dir, '.astia-images', '106'));
  expect(cached.sort()).toEqual(['106-f1.jpg', '106-f3.jpg']);
});

// The space of the cached Images.
async function used() {
  return (await cache.status()).used;
}

test('the next fetch after bringing back fits the cache to its cap', async () => {
  const away = join(dir, 'ssd');
  await mkdir(away);
  await cache.offloadFolder.set(away);
  await Promise.all([1, 2, 3].map(async (n) => await open('103', n)));
  await cache.offload('103', [1]);
  await cache.setCap(2.5 * IMAGE_BYTES);
  await cache.bringBack('103');
  expect(await used()).toBe(3 * IMAGE_BYTES);
  await open('102', 1);
  expect(await used()).toBeLessThanOrEqual(2.5 * IMAGE_BYTES);
});

test('shrinks to a lowered cap at once, and clears', async () => {
  expect(await used()).toBe(0);
  await open('109', 1);
  await Bun.sleep(5);
  await open('109', 2);
  await Bun.sleep(5);
  await open('109', 3);
  expect(await used()).toBe(3 * IMAGE_BYTES);
  await cache.setCap(1.5 * IMAGE_BYTES);
  expect(await readdir(join(dir, '.astia-images', '109'))).toEqual([
    '109-f3.jpg'
  ]);
  await cache.clear();
  expect(await used()).toBe(0);
  expect(await readdir(join(dir, '.astia-images'))).toEqual([]);
});

test('offers the caps its disk has room for, the largest of them', () => {
  expect(capChoices(30 * GB, 5 * GB)).toEqual([5 * GB, 10 * GB, 20 * GB]);
  // With little room, the list has the smallest cap and the cap that is set.
  expect(capChoices(1 * GB, 20 * GB)).toEqual([5 * GB, 20 * GB]);
  expect(capChoices(1000 * GB, 5 * GB)).toEqual(
    [5, 40, 80, 160, 320, 640].map((n) => n * GB)
  );
});

async function freeSpace() {
  return await Promise.resolve(30 * GB);
}

async function writeSettings(root: string, settings: unknown) {
  await mkdir(root, { recursive: true });
  await Bun.write(join(root, 'settings.local.json'), JSON.stringify(settings));
}

test('reads the cap saved for the install before anything else', async () => {
  const root = join(dir, 'saved');
  await writeSettings(root, { scanCacheBytes: 10 * GB });
  expect(await openCache({ astia, root, freeSpace }).status()).toEqual({
    cap: 10 * GB,
    used: 0,
    kept: 0,
    caps: [5 * GB, 10 * GB, 20 * GB]
  });
  // A cap that the app no longer offers changes to the default.
  await writeSettings(root, { scanCacheBytes: 1 * GB });
  expect((await openCache({ astia, root }).status()).cap).toBe(5 * GB);
});

test("saving a cap keeps the install's other settings", async () => {
  await writeSettings(dir, { theme: 'dark', scanCacheBytes: 5 * GB });
  await cache.setCap(20 * GB);
  expect(await Bun.file(join(dir, 'settings.local.json')).json()).toEqual({
    theme: 'dark',
    scanCacheBytes: 20 * GB
  });
  expect((await openCache({ astia, root: dir }).status()).cap).toBe(20 * GB);
});

test('caches on two data folders share neither files nor a queue', async () => {
  const other = openCache({
    astia,
    root: join(dir, 'other')
  });
  await open('101', 9);
  hold = Promise.withResolvers();
  const held = open('101', 1);
  await until(() => fetched.length === 2);
  // The other cache does not wait behind the held Image. It fetches its own
  // Image.
  const elsewhere = other.image(
    { volumeId: '101', image: 9 },
    'full',
    new AbortController().signal
  );
  await until(() => fetched.length === 3);
  hold.resolve();
  expect(await elsewhere).toBe(
    join(dir, 'other', '.astia-images', '101', '101-f9.jpg')
  );
  await held;
  expect(fetched).toEqual(['101-f9', '101-f1', '101-f9']);
});

describe('a re-scanned Volume', () => {
  // Volume 301 has ten Images. Astia films it again with eight.
  function rescanned() {
    const astia = memoryAstia({
      '3': { volumes: [{ id: '301', label: 'Volume 301', images: IMAGES }] }
    });
    return { astia, cache: openCache({ astia, root: dir }) };
  }

  function at(image: number) {
    return { volumeId: '301', image };
  }

  const signal = new AbortController().signal;

  test('leaves the filming as it was until refreshed', async () => {
    const { astia, cache: scans } = rescanned();
    await scans.image(at(2), 'full', signal);
    astia.rescan('301', 8);
    const failed = await scans
      .image(at(5), 'full', signal)
      .catch((err: unknown) => err);
    expect(failed).toBeInstanceOf(NoImageError);
    expect(astia.asked.filter((a) => a.startsWith('refresh'))).toEqual([]);
    expect(await scans.image(at(2), 'full', signal)).toBe(
      join(dir, '.astia-images', '301', '301-f2.jpg')
    );
    await scans.refresh('301');
    expect(await readdir(join(dir, '.astia-images', '301'))).toEqual([]);
    expect(await scans.image(at(5), 'full', signal)).toBe(
      join(dir, '.astia-images', '301', '301-2-f5.jpg')
    );
  });

  test('refreshed, the old filming leaves the offload folder too', async () => {
    const { astia, cache: scans } = rescanned();
    const away = join(dir, 'ssd');
    await mkdir(away);
    await scans.offloadFolder.set(away);
    await scans.image(at(2), 'full', signal);
    await scans.archive();
    expect(await readdir(join(away, '301'))).toEqual(['301-f2.jpg']);
    astia.rescan('301', 8);
    await scans.refresh('301');
    expect(await readdir(join(away, '301'))).toEqual([]);
  });

  test('switched while the offload folder was away, the old filming leaves it at the next sync', async () => {
    const { astia, cache: scans } = rescanned();
    const away = join(dir, 'ssd');
    await mkdir(away);
    await scans.offloadFolder.set(away);
    await scans.image(at(2), 'full', signal);
    await scans.archive();
    await rename(away, `${away}-off`);
    astia.rescan('301', 8);
    await scans.refresh('301');
    await scans.image(at(3), 'full', signal);
    await rename(`${away}-off`, away);
    // The function also removes a stopped copy, but not a copy that is on its
    // way in.
    const cutOff = join(away, '301', '301-2-f4.jpg.1.part');
    await Bun.write(cutOff, 'x');
    const old = new Date(Date.now() - 120_000);
    await utimes(cutOff, old, old);
    await Bun.write(join(away, '301', '301-2-f5.jpg.2.part'), 'x');
    await scans.archive();
    expect((await readdir(join(away, '301'))).toSorted()).toEqual([
      '301-2-f3.jpg',
      '301-2-f5.jpg.2.part'
    ]);
  });

  test("doesn't ask Astia for an Image a peek found gone", async () => {
    const { astia, cache: scans } = rescanned();
    await scans.image(at(2), 'full', signal);
    astia.rescan('301', 8);
    await astia.peekImages('301');
    const failed = await scans
      .image(at(5), 'thumb', signal)
      .catch((err: unknown) => err);
    expect(failed).toBeInstanceOf(NoImageError);
    expect(astia.asked).not.toContain('bytes 301-t5');
    // An Image on disk still shows.
    expect(await scans.image(at(2), 'full', signal)).toBe(
      join(dir, '.astia-images', '301', '301-f2.jpg')
    );
  });
});

test('says what of a Volume is on disk', async () => {
  expect(await cache.onDisk('105')).toEqual({
    images: IMAGES,
    cached: 0,
    bytes: 0
  });
  await open('105', 1);
  await thumb('105', 1);
  await open('105', 2);
  expect(await cache.onDisk('105')).toEqual({
    images: IMAGES,
    cached: 2,
    bytes: 3 * IMAGE_BYTES
  });
});
