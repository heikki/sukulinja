import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { NoImageError, openAstia, volumeYears } from './astia';

const ARCHIVE = '100';

function unit(id: string, level: string, label: string) {
  return {
    name: 'UNIT',
    children: [
      { name: 'ID', tagData: id },
      { name: 'TASO', tagData: level },
      { name: 'LABEL', tagData: label },
      { name: 'DIGI', tagData: 'true' }
    ]
  };
}

function file(id: string) {
  return { name: 'FILE', children: [{ name: 'URL', tagData: id }] };
}

// The Astia answers by request path, after the base URL. The archive has a
// population register with one Volume, a series of movers that the crawl can
// skip, and a series with another Volume.
const ANSWERS: Readonly<Record<string, unknown>> = {
  [`ws/aineisto/readOne.php?id=${ARCHIVE}`]: {
    titles: 'Juvan seurakunnan arkisto',
    sisaltyvat: [
      unit('110', 'series', 'II KIRKONARKISTO'),
      unit('120', 'series', 'I VÄESTÖREKISTERIARKISTO')
    ]
  },
  'ws/aineisto/readOne.php?id=120': {
    sisaltyvat: [
      unit('121', 'file', 'I Aa:1 Pää- ja rippikirjat (1790-1796)'),
      unit('122', 'series', 'Muuttaneiden luettelot'),
      unit('123', 'series', 'Lastenkirjat')
    ]
  },
  'ws/aineisto/readOne.php?id=123': {
    sisaltyvat: [
      unit(
        '124',
        'file',
        'I Ab:1 Lastenkirjat, 1801-1803, 1806-1810 (1801-1810)'
      )
    ]
  },
  'ws/aineisto/digitoidut.php?id=121': {
    isot: [file('121-f1'), file('121-f2')],
    pienet: [file('121-t1'), file('121-t2')]
  }
};

// The answer of Astia for a Volume that it has not digitized.
const NO_FILES = 'Virheellinen haku. Ei tiedostoja.';

// The current Astia answers. They are ANSWERS, unless a test scans a Volume
// again.
let answers: Record<string, unknown> = {};
let dir = '';
// The sent requests, after the base URL of Astia.
let sent: string[] = [];
// The statuses or 200 bodies that come before the real answer, in order.
let failures: Array<number | Uint8Array<ArrayBuffer>> = [];
// The waits of the client. The test keeps them and does not wait.
let waits: number[] = [];

async function wait(ms: number) {
  waits.push(ms);
  await Promise.resolve();
}

async function fakeFetch(url: string) {
  const path = url.replace(/^https:\/\/astia\.narc\.fi\/uusiastia\//, '');
  sent.push(path);
  const status = failures.shift();
  if (status instanceof Uint8Array) {
    return await Promise.resolve(new Response(status));
  }
  if (status !== undefined) {
    return await Promise.resolve(new Response('', { status }));
  }
  if (path.startsWith('ws/getFile.php')) {
    return await Promise.resolve(new Response(new Uint8Array([0xff, 0xd8])));
  }
  const answer = answers[path];
  if (answer === NO_FILES) {
    return await Promise.resolve(new Response(NO_FILES, { status: 500 }));
  }
  return await Promise.resolve(
    answer === undefined
      ? new Response('', { status: 404 })
      : Response.json(answer)
  );
}

// The error of the request. The request must fail.
async function failure(request: Promise<unknown>) {
  return await request
    .then(() => 'succeeded')
    .catch((err: unknown) => String(err));
}

function open(cacheDir = join(dir, 'cache')) {
  return openAstia(cacheDir, { fetch: fakeFetch, sleep: wait });
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'astia-'));
  answers = { ...ANSWERS };
  sent = [];
  failures = [];
  waits = [];
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

test('reads a volume label into its span and parts', () => {
  expect(volumeYears('I Aa:5 Pää- ja rippikirjat (1790-1796)')).toEqual({
    years: { from: 1790, to: 1796 },
    parts: [{ from: 1790, to: 1796 }]
  });
  expect(
    volumeYears(
      'I Aa:3 Pää- ja rippikirjat, 1766-1771, 1788-1789 kylät Hankamäki-Orala (1766-1789)'
    )
  ).toEqual({
    years: { from: 1766, to: 1789 },
    parts: [
      { from: 1766, to: 1771 },
      { from: 1788, to: 1789 }
    ]
  });
  expect(volumeYears('Kirkkokurin alaisten luettelot, 1788')).toEqual({
    years: { from: 1788, to: 1788 },
    parts: [{ from: 1788, to: 1788 }]
  });
});

test("crawls the population register's Volumes, skipping series that can't hold them", async () => {
  expect(await open().archiveVolumes(ARCHIVE)).toEqual([
    {
      id: '121',
      level: 'file',
      label: 'I Aa:1 Pää- ja rippikirjat (1790-1796)',
      digitized: true,
      kind: 'rippi',
      years: { from: 1790, to: 1796 },
      parts: [{ from: 1790, to: 1796 }],
      sshy: null
    },
    {
      id: '124',
      level: 'file',
      label: 'I Ab:1 Lastenkirjat, 1801-1803, 1806-1810 (1801-1810)',
      digitized: true,
      kind: 'lasten',
      years: { from: 1801, to: 1810 },
      parts: [
        { from: 1801, to: 1803 },
        { from: 1806, to: 1810 }
      ],
      sshy: null
    }
  ]);
  expect(sent.toSorted()).toEqual([
    `ws/aineisto/readOne.php?id=${ARCHIVE}`,
    'ws/aineisto/readOne.php?id=120',
    'ws/aineisto/readOne.php?id=123'
  ]);
});

test("gives a Volume's Images, the archive's title and an Image's bytes", async () => {
  const astia = open();
  expect(await astia.volumeImages('121')).toEqual(['121-f1', '121-f2']);
  expect(await astia.volumeImages('121', 'thumb')).toEqual([
    '121-t1',
    '121-t2'
  ]);
  expect(await astia.archiveTitle(ARCHIVE)).toBe('Juvan seurakunnan arkisto');
  expect(await astia.archiveTitle('999')).toBeNull();
  expect(await astia.imageBytes('121', '121-f2')).toEqual(
    new Uint8Array([0xff, 0xd8])
  );
});

test('keeps answers in its folder, for the next Astia opened on it', async () => {
  const first = await open().archiveVolumes(ARCHIVE);
  await open().volumeImages('121');
  sent = [];
  const again = open();
  expect(await again.archiveVolumes(ARCHIVE)).toEqual(first);
  expect(await again.volumeImages('121')).toEqual(['121-f1', '121-f2']);
  expect(sent).toEqual([]);
});

test('asks for the Volumes of this moment each time', async () => {
  const astia = open();
  const kept = await astia.archiveVolumes(ARCHIVE);
  sent = [];
  expect(await astia.archiveVolumesNow(ARCHIVE)).toEqual(kept);
  expect(sent).toHaveLength(3);
});

test('Astias on different folders share nothing', async () => {
  await open(join(dir, 'a')).archiveVolumes(ARCHIVE);
  sent = [];
  await open(join(dir, 'b')).archiveVolumes(ARCHIVE);
  expect(sent).toHaveLength(3);
});

test("doesn't keep a failure: the next call asks again", async () => {
  const astia = open();
  failures = [404];
  expect(await failure(astia.archiveVolumes(ARCHIVE))).toBe(
    `AstiaError: 404 ws/aineisto/readOne.php?id=${ARCHIVE}`
  );
  expect((await astia.archiveVolumes(ARCHIVE)).map((v) => v.id)).toEqual([
    '121',
    '124'
  ]);
});

test('retries a failing Image briefly, then gives up', async () => {
  failures = [503, 503, 503];
  expect(await failure(open().imageBytes('121', '121-f1'))).toMatch(
    /^AstiaError: 503 /
  );
  expect(sent).toHaveLength(3);
  expect(waits).toEqual([500, 1000]);
});

// The start of the PNG that Astia sometimes gives instead of an Image.
const PLACEHOLDER = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

test("retries Astia's placeholder in place of an Image", async () => {
  failures = [PLACEHOLDER];
  expect(await open().imageBytes('121', '121-t1')).toEqual(
    new Uint8Array([0xff, 0xd8])
  );
  expect(sent).toHaveLength(2);
});

test("gives up on an Image that stays Astia's placeholder: it has no such file", async () => {
  failures = [PLACEHOLDER, PLACEHOLDER, PLACEHOLDER];
  const gone = await open()
    .imageBytes('121', '121-t1')
    .catch((err: unknown) => err);
  expect(gone).toBeInstanceOf(NoImageError);
  expect(String(gone)).toMatch(/^NoImageError: no image /);
  expect(sent).toHaveLength(3);
});

const IMAGES_121 = 'ws/aineisto/digitoidut.php?id=121';

// Astia has a new filming of Volume 121, with three Images.
function rescan121() {
  answers[IMAGES_121] = {
    isot: [file('121-2-f1'), file('121-2-f2'), file('121-2-f3')],
    pienet: [file('121-2-t1'), file('121-2-t2'), file('121-2-t3')]
  };
}

test("asks for a re-scanned Volume's list again, and keeps the new one", async () => {
  await open().volumeImages('121');
  rescan121();
  const astia = open();
  expect(await astia.volumeImages('121')).toEqual(['121-f1', '121-f2']);
  sent = [];
  await astia.refreshImages('121');
  expect(sent).toEqual([IMAGES_121]);
  const renewed = ['121-2-f1', '121-2-f2', '121-2-f3'];
  expect(await astia.volumeImages('121')).toEqual(renewed);
  expect(await open().volumeImages('121')).toEqual(renewed);
  expect(sent).toEqual([IMAGES_121]);
});

test("peeks at a Volume's list now, keeping the cached one", async () => {
  const astia = open();
  await astia.volumeImages('121');
  rescan121();
  sent = [];
  const [now] = await Promise.all([
    astia.peekImages('121'),
    astia.peekImages('121')
  ]);
  expect(now).toEqual(['121-2-f1', '121-2-f2', '121-2-f3']);
  expect(sent).toEqual([IMAGES_121]);
  expect(await astia.volumeImages('121')).toEqual(['121-f1', '121-f2']);
  expect(await open().volumeImages('121')).toEqual(['121-f1', '121-f2']);
});

test('knows a file gone with a re-scan once it has peeked', async () => {
  const astia = open();
  await astia.volumeImages('121');
  rescan121();
  expect(await astia.isGone('121', '121-f1')).toBe(false);
  await astia.peekImages('121');
  expect(await astia.isGone('121', '121-f1')).toBe(true);
  expect(await astia.isGone('121', '121-t2')).toBe(true);
  expect(await astia.isGone('121', '121-2-f3')).toBe(false);
  expect(await astia.isGone('121', '121-2-t3')).toBe(false);
  await astia.refreshImages('121');
  expect(await astia.isGone('121', '121-f1')).toBe(false);
});

test('keeps a re-scan found for the next run, while Astia is down', async () => {
  await open().volumeImages('121');
  rescan121();
  await open().peekImages('121');
  const next = open();
  failures = [500, 500, 500];
  expect(await next.isGone('121', '121-f1')).toBe(true);
  expect(await next.peekImages('121')).toEqual([
    '121-2-f1',
    '121-2-f2',
    '121-2-f3'
  ]);
});

test('forgets a kept re-scan once the list is kept anew', async () => {
  await open().volumeImages('121');
  rescan121();
  await open().peekImages('121');
  await open().refreshImages('121');
  const next = open();
  expect(await next.isGone('121', '121-f1')).toBe(false);
  failures = [500, 500, 500];
  expect(await failure(next.peekImages('121'))).toMatch(/^AstiaError/);
});

test('keeps no re-scan when Astia lists the Volume as cached', async () => {
  await open().volumeImages('121');
  await open().peekImages('121');
  failures = [500, 500, 500];
  expect(await failure(open().peekImages('121'))).toMatch(/^AstiaError/);
});

test('peeks once per run, and again once the list is kept anew', async () => {
  const astia = open();
  await astia.peekImages('121');
  await astia.peekImages('121');
  expect(sent).toEqual([IMAGES_121]);
  await astia.refreshImages('121');
  await astia.peekImages('121');
  expect(sent).toEqual([IMAGES_121, IMAGES_121, IMAGES_121]);
});

test('refreshes asked for at once share one request', async () => {
  const astia = open();
  await astia.volumeImages('121');
  rescan121();
  sent = [];
  await Promise.all([astia.refreshImages('121'), astia.refreshImages('121')]);
  expect(sent).toEqual([IMAGES_121]);
  expect(await astia.volumeImages('121', 'thumb')).toHaveLength(3);
});

test('a failed refresh keeps the list it had', async () => {
  const astia = open();
  await astia.volumeImages('121');
  failures = [404];
  expect(await failure(astia.refreshImages('121'))).toBe(
    `AstiaError: 404 ${IMAGES_121}`
  );
  expect(await astia.volumeImages('121')).toEqual(['121-f1', '121-f2']);
  expect(await open().volumeImages('121')).toEqual(['121-f1', '121-f2']);
});

test("doesn't wait out a rate limit on an Image", async () => {
  failures = [429];
  expect(await failure(open().imageBytes('121', '121-f1'))).toMatch(
    /^AstiaError: 429 /
  );
  expect(sent).toHaveLength(1);
});

test("a request that can't reach Astia throws an AstiaError", async () => {
  const astia = openAstia(join(dir, 'cache'), {
    fetch: async () => await Promise.reject(new TypeError('network down')),
    sleep: wait
  });
  expect(await failure(astia.archiveVolumes(ARCHIVE))).toBe(
    `AstiaError: TypeError: network down on ws/aineisto/readOne.php?id=${ARCHIVE}`
  );
  expect(await failure(astia.imageBytes('121', '121-f1'))).toMatch(
    /^AstiaError: TypeError: network down on ws\/getFile/
  );
  expect(await astia.archiveTitle(ARCHIVE)).toBeNull();
});

// The maintenance notice of Astia: a 200 instead of any answer.
function notice() {
  return new TextEncoder().encode('<!DOCTYPE html><p>huoltokatko</p>');
}

test('a notice page in place of an answer throws an AstiaError, and is not kept', async () => {
  const astia = open();
  failures = [notice()];
  expect(await failure(astia.archiveVolumes(ARCHIVE))).toBe(
    `AstiaError: not JSON on ws/aineisto/readOne.php?id=${ARCHIVE}`
  );
  failures = [notice()];
  expect(await failure(astia.peekImages('121'))).toBe(
    `AstiaError: not JSON on ${IMAGES_121}`
  );
  await astia.volumeImages('121');
  failures = [notice()];
  expect(await failure(astia.refreshImages('121'))).toBe(
    `AstiaError: not JSON on ${IMAGES_121}`
  );
  expect(await open().volumeImages('121')).toEqual(['121-f1', '121-f2']);
  expect((await open().archiveVolumes(ARCHIVE)).map((v) => v.id)).toEqual([
    '121',
    '124'
  ]);
});

test('has no Images of a Volume that Astia has not digitized, without a wait', async () => {
  const path = 'ws/aineisto/digitoidut.php?id=125';
  answers[path] = NO_FILES;
  const astia = open();
  expect(await astia.volumeImages('125')).toEqual([]);
  expect(await astia.imagesNow('125')).toEqual([]);
  expect(await astia.peekImages('125')).toEqual([]);
  expect(sent).toEqual([path, path, path]);
  expect(waits.filter((ms) => ms > 1000)).toEqual([]);
  // Astia digitizes it. The next run finds the Images.
  answers[path] = { isot: [file('125-f1')], pienet: [file('125-t1')] };
  expect(await open().volumeImages('125')).toEqual(['125-f1']);
});

test('keeps the Images of a Volume when Astia says that it has none', async () => {
  await open().volumeImages('121');
  answers[IMAGES_121] = NO_FILES;
  const astia = open();
  expect(await failure(astia.peekImages('121'))).toMatch(/^AstiaError/);
  expect(await failure(astia.refreshImages('121'))).toMatch(/^AstiaError/);
  expect(await open().volumeImages('121')).toHaveLength(2);
});
