import {
  afterEach,
  beforeEach,
  describe,
  expect,
  setSystemTime,
  test
} from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { AstiaError, volumeOf } from '@/server/books/astia/astia';
import { memoryAstia } from '@/server/books/astia/memory-astia';
import type { MemoryAstia } from '@/server/books/astia/memory-astia';
import { memoryParishes } from '@/server/books/astia/parishes';
import { openStorage } from '@/server/books/storage';
import { memoryKeyStore } from '@/server/common/key-store';

import { openImageSources } from './image-sources';
import type { NumberedImage } from './links';
import { openLogin } from './login';
import type { Login } from './login';
import { memorySshy, SSHY_LOGIN } from './memory-sshy';
import type { MemorySshy } from './memory-sshy';

const ARCHIVE = '10';
const NOW = new AbortController().signal;

let root = '';
let astia: MemoryAstia;
let sshy: MemorySshy;
let login: Login;
let numbered: Record<string, NumberedImage[]> = {};
let saves = true;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'image-sources-'));
  astia = memoryAstia({
    [ARCHIVE]: {
      title: 'Keksityn seurakunnan arkisto',
      volumes: [
        { id: '1', label: 'I Aa:1 Rippikirjat (1870-1879)', images: 5 },
        {
          id: '2',
          label: 'I C:4 Luettelot (1880-1889)',
          images: 0,
          digitized: false
        },
        {
          id: '3',
          label: 'I C:5 Luettelot (1890-1899)',
          images: 0,
          digitized: false
        }
      ]
    }
  });
  const years = { from: 1880, to: 1889 };
  const book = { years, film: 'MKO1', code: 'I C:4' };
  sshy = memorySshy({
    Keksitty: [
      { ...book, id: '100', kind: 'syntyneet', pages: [[], [1, 2]] },
      { ...book, id: '101', kind: 'vihityt', pages: [[1, 2]] }
    ]
  });
  login = openLogin(memoryKeyStore(), root);
  await login.set(SSHY_LOGIN);
  numbered = {};
  saves = true;
});

afterEach(async () => {
  setSystemTime();
  await rm(root, { recursive: true, force: true });
});

function open() {
  return openImageSources({
    astia,
    sshy,
    login,
    parishes: memoryParishes([{ archiveId: ARCHIVE, spellings: ['Keksitty'] }]),
    root,
    numbered: async ({ id }, readings) => {
      await Promise.resolve();
      if (!saves) throw new Error('no save');
      numbered[id] = readings;
    }
  });
}

async function listed(sources = open()) {
  const volumes = await sources.astia.archiveVolumes(ARCHIVE);
  return volumes.map(({ id, digitized, sshy: at }) => [id, digitized, at]);
}

const FILES = ['sshy-100-1', 'sshy-100-2', 'sshy-101-1'];

test('gives a Volume that Astia did not digitize the Images of its books at SSHY', async () => {
  const sources = open();
  expect(await listed(sources)).toEqual([
    ['1', true, null],
    ['2', true, { astiaHas: false }],
    ['3', false, null]
  ]);
  expect(await sources.astia.cachedImages('2')).toBeNull();
  expect(await sources.astia.volumeImages('2')).toEqual(FILES);
  expect(await sources.astia.cachedImages('2')).toEqual(FILES);
  expect(await sources.astia.peekImages('2')).toEqual(FILES);
  expect(numbered).toEqual({
    2: [
      { image: 2, pages: [1, 2] },
      { image: 3, pages: [1, 2] }
    ]
  });
  await sources.astia.imageBytes('2', 'sshy-100-2');
  expect(sshy.asked.at(-1)).toBe('image 100 2');
  expect(await sources.astia.volumeImages('1')).toHaveLength(5);
});

test('sees no new scan while the first use is in progress', async () => {
  const { astia: both } = open();
  const [peeked, files] = await Promise.all([
    both.peekImages('2'),
    both.volumeImages('2')
  ]);
  expect(peeked).toEqual(files);
  expect(sshy.asked.filter((a) => a === 'index 100')).toHaveLength(1);
});

test('asks SSHY for nothing without a login', async () => {
  await login.remove();
  const sources = open();
  expect(await listed(sources)).toEqual([
    ['1', true, null],
    ['2', false, null],
    ['3', false, null]
  ]);
  expect(await sources.astia.volumeImages('2')).toEqual([]);
  expect(sshy.asked).toEqual([]);
});

test('asks SSHY for nothing while its switch is off', async () => {
  await login.turn(false);
  const sources = open();
  expect((await listed(sources))[1]).toEqual(['2', false, null]);
  expect(sshy.asked).toEqual([]);
  await login.turn(true);
  expect((await listed(sources))[1]).toEqual(['2', true, { astiaHas: false }]);
});

test('keeps the books of a used Volume after a restart without the login', async () => {
  await open().astia.volumeImages('2');
  await login.remove();
  const asked = sshy.asked.length;
  const later = open();
  expect(await later.astia.volumeImages('2')).toEqual(FILES);
  expect((await listed(later))[1]).toEqual(['2', true, { astiaHas: false }]);
  expect(sshy.asked).toHaveLength(asked);
});

test('shows the lists of Astia while SSHY is down', async () => {
  sshy.down = true;
  const sources = open();
  expect((await listed(sources))[1]).toEqual(['2', false, null]);
  const { length } = sshy.asked;
  await listed(sources);
  expect(sshy.asked).toHaveLength(length);
});

test('uses the Images of Astia when it has digitized the Volume before the first use', async () => {
  astia.rescan('2', 7);
  const sources = open();
  await listed(sources);
  expect(await sources.astia.volumeImages('2')).toHaveLength(7);
  expect((await listed(sources))[1]).toEqual(['2', true, null]);
  expect(await sources.atSshy('2')).toBeNull();
});

test('tells when Astia digitizes a used Volume, and keeps the Images', async () => {
  const sources = open();
  await sources.astia.volumeImages('2');
  expect(await sources.atSshy('2')).toEqual({ astiaHas: false });
  astia.rescan('2', 7);
  expect(await sources.atSshy('2')).toEqual({ astiaHas: true });
  expect((await listed(sources))[1]).toEqual(['2', true, { astiaHas: true }]);
  expect(await sources.astia.volumeImages('2')).toEqual(FILES);
});

test('asks Astia about each used Volume once a week', async () => {
  await open().astia.volumeImages('2');
  astia.rescan('2', 7);
  const file = Bun.file(join(root, 'sshy.local.json'));
  await open().checkAstia();
  expect((await listed())[1]).toEqual(['2', true, { astiaHas: false }]);
  const old = (await file.text()).replace(
    /"asked": "[^"]+"/u,
    '"asked": "2026-01-01"'
  );
  await Bun.write(file, old);
  await open().checkAstia();
  expect((await listed())[1]).toEqual(['2', true, { astiaHas: true }]);
});

test('knows the Images of Astia after a first use that found them there', async () => {
  const sources = open();
  await listed(sources);
  astia.rescan('2', 7);
  expect(await sources.astia.volumeImages('2')).toHaveLength(7);
  expect(await sources.astia.cachedImages('2')).toHaveLength(7);
});

test('asks SSHY again after a new login, not after the same failure', async () => {
  const sources = open();
  sshy.down = true;
  await listed(sources);
  sshy.down = false;
  expect((await listed(sources))[1]).toEqual(['2', false, null]);
  await login.set(SSHY_LOGIN);
  expect((await listed(sources))[1]).toEqual(['2', true, { astiaHas: false }]);
});

test('finds the books at SSHY some time after a failure', async () => {
  const sources = open();
  sshy.down = true;
  await listed(sources);
  sshy.down = false;
  setSystemTime(Date.now() + 2 * 60 * 1000);
  expect((await listed(sources))[1]).toEqual(['2', true, { astiaHas: false }]);
});

test('keeps no source when Astia does not answer at the first use', async () => {
  const sources = open();
  await listed(sources);
  const { imagesNow } = astia;
  astia.imagesNow = async () => {
    await Promise.resolve();
    throw new AstiaError('down');
  };
  await expect(sources.astia.volumeImages('2')).rejects.toThrow('down');
  expect(await sources.uses('2')).toBe(false);
  astia.imagesNow = imagesNow;
  expect(await sources.astia.volumeImages('2')).toEqual(FILES);
});

test('saves the page numbers later when the first save fails', async () => {
  const sources = open();
  saves = false;
  await expect(sources.astia.volumeImages('2')).rejects.toThrow('no save');
  expect(await sources.astia.volumeImages('2')).toEqual(FILES);
  saves = true;
  await sources.atSshy('2');
  expect(numbered['2']).toHaveLength(2);
  numbered = {};
  await sources.atSshy('2');
  expect(numbered).toEqual({});
});

test('keeps the mark when the list of Astia has the Volume digitized', async () => {
  const sources = open();
  await sources.astia.volumeImages('2');
  const { archiveVolumes } = astia;
  astia.archiveVolumes = async (id) =>
    (await archiveVolumes(id)).map((v) => ({ ...v, digitized: true }));
  expect((await listed(open()))[1]).toEqual(['2', true, { astiaHas: true }]);
});

test('two processes keep their Volumes in one file', async () => {
  sshy = memorySshy({
    Keksitty: ['I C:4', 'I C:5'].map((code, i) => ({
      id: String(i),
      kind: 'syntyneet',
      years: { from: 1880, to: 1899 },
      film: 'MKO1',
      code,
      pages: [[]]
    }))
  });
  const [app, dev] = [open(), open()];
  await listed(dev);
  await app.astia.volumeImages('2');
  await dev.astia.volumeImages('3');
  expect(await app.uses('3')).toBe(true);
  expect(await open().uses('2')).toBe(true);
});

test('Storage makes the thumbnail of an Image that is here, and downloads no Volume', async () => {
  const image = await Bun.file(
    'test/e2e/fixtures/church-book-page.jpg'
  ).bytes();
  sshy.imageBytes = async () => await Promise.resolve(image);
  const storage = openStorage({
    astia: open().astia,
    root,
    citedImages: async () => await Promise.resolve([])
  });
  const at = { volumeId: '2', image: 2 };
  expect(await storage.images.image(at, 'thumb', NOW)).toBeNull();
  expect(await storage.images.image(at, 'full', NOW)).toEndWith(
    '/2/sshy-100-2.jpg'
  );
  const thumb = await storage.images.image(at, 'thumb', NOW);
  expect(thumb).toEndWith('/2/sshy-100-2-thumb.jpg');
  const { width, height } = await new Bun.Image(thumb!).metadata();
  expect(Math.min(width, height)).toBe(250);
  await storage.volumes.download('2');
  while (storage.volumes.downloads()[0]?.state !== 'stopped') {
    await Bun.sleep(1);
  }
  expect(storage.volumes.downloads()).toEqual([
    { volumeId: '2', state: 'stopped', error: 'sshy' }
  ]);
});

describe('a book that Astia does not list', () => {
  const ID = 'sshy-200';

  beforeEach(() => {
    sshy = memorySshy({
      Keksitty: [
        {
          id: '200',
          kind: 'rippikirja',
          years: { from: 1910, to: 1919 },
          film: 'AP_I',
          code: 'I Aa:38',
          pages: [[1], [2, 3]]
        }
      ]
    });
  });

  async function own(sources = open()) {
    const volumes = await sources.astia.archiveVolumes(ARCHIVE);
    return volumes.find((v) => v.id === ID);
  }

  test('is a Volume of its own, and asks Astia for nothing', async () => {
    const sources = open();
    expect(await own(sources)).toMatchObject({
      label: 'I Aa:38 Rippikirja (1910-1919)',
      kind: 'rippi',
      years: { from: 1910, to: 1919 },
      digitized: true,
      sshy: { astiaHas: false }
    });
    expect(await sources.astia.cachedImages(ID)).toBeNull();
    const files = ['sshy-200-1', 'sshy-200-2'];
    expect(await sources.astia.volumeImages(ID)).toEqual(files);
    expect(await sources.astia.peekImages(ID)).toEqual(files);
    expect(await sources.astia.isGone(ID, files[0]!)).toBe(false);
    await sources.astia.refreshImages(ID);
    expect(await sources.atSshy(ID)).toEqual({ astiaHas: false });
    expect(astia.asked.filter((a) => a.includes(ID))).toEqual([]);
  });

  test('stays in the list after its first use, also without the login', async () => {
    await open().astia.volumeImages(ID);
    await login.remove();
    expect(await own()).toMatchObject({ sshy: { astiaHas: false } });
    expect(await open().astia.volumeImages(ID)).toHaveLength(2);
  });

  test('gives the reason when it cannot be opened', async () => {
    await login.remove();
    expect(await own()).toBeUndefined();
    await expect(open().astia.volumeImages(ID)).rejects.toThrow('no login');
  });

  test('tells when Astia lists and digitizes it', async () => {
    await open().astia.volumeImages(ID);
    // The kept list of the archive is old, so the weekly check asks again.
    astia.archiveVolumesNow = async () =>
      await Promise.resolve([
        volumeOf({
          id: '4',
          level: 'file',
          label: 'I Aa:38 Rippikirjat (1910-1919)',
          digitized: true
        })
      ]);
    const sources = open();
    await sources.checkAstia();
    expect(await sources.atSshy(ID)).toEqual({ astiaHas: false });
    setSystemTime(Date.now() + 8 * 24 * 60 * 60 * 1000);
    await sources.checkAstia();
    expect(await sources.atSshy(ID)).toEqual({ astiaHas: true });
    expect(await own(sources)).toMatchObject({ sshy: { astiaHas: true } });
  });

  test('has no second Volume of its film after the first use', async () => {
    const { books } = sshy;
    sshy.books = async (parish) => {
      const all = await books(parish);
      return [...all, { ...all[0]!, id: '201', film: 'MKO1' }];
    };
    await open().astia.volumeImages(ID);
    const volumes = await open().astia.archiveVolumes(ARCHIVE);
    expect(volumes.filter((v) => v.id.startsWith('sshy-'))).toHaveLength(1);
  });
});

test('a book of more than one Volume is a Volume of its own', async () => {
  const volume = { images: 0, digitized: false };
  astia = memoryAstia({
    [ARCHIVE]: {
      title: 'Keksityn seurakunnan arkisto',
      volumes: [
        'I Aa:31 Rippikirjat, I Aho - Niemi',
        'I Aa:32 Rippikirjat, II Oja - Salo'
      ].map((label, i) => ({
        ...volume,
        id: `${i}`,
        label: `${label} (1890-1899)`
      }))
    }
  });
  sshy = memorySshy({
    Keksitty: [
      {
        id: '300',
        kind: 'rippikirja',
        years: { from: 1890, to: 1899 },
        film: 'MKO166-205',
        code: '',
        pages: [[1], [2]]
      }
    ]
  });
  const sources = open();
  const volumes = await sources.astia.archiveVolumes(ARCHIVE);
  expect(volumes.map((v) => [v.label, v.digitized])).toEqual([
    ['I Aa:31 Rippikirjat, I Aho - Niemi (1890-1899)', false],
    ['I Aa:32 Rippikirjat, II Oja - Salo (1890-1899)', false],
    ['Rippikirja, MKO166-205 (1890-1899)', true]
  ]);
  expect(await sources.astia.volumeImages('sshy-300')).toHaveLength(2);
  // It stays one Volume after its first use.
  expect(await open().astia.archiveVolumes(ARCHIVE)).toHaveLength(3);
});

describe('a used book', () => {
  function list(...labels: string[]) {
    astia = memoryAstia({
      [ARCHIVE]: {
        title: 'Keksityn seurakunnan arkisto',
        volumes: labels.map((label, i) => ({
          id: `${i}`,
          label,
          images: 0,
          digitized: false
        }))
      }
    });
  }
  const first = 'I Aa:31 Rippikirjat, I Aho - Niemi (1880-1889)';
  const book = { film: 'MKO1', code: '', pages: [[1], [2]] };
  const years = { from: 1880, to: 1889 };

  beforeEach(() => {
    sshy = memorySshy({
      Keksitty: [{ ...book, years, id: '300', kind: 'rippikirja' }]
    });
    list(first);
  });

  const second = 'I Aa:32 Rippikirjat, II Oja - Salo (1880-1889)';
  const files = ['sshy-300-1', 'sshy-300-2'];

  test('stays in its Volume when Astia lists another part', async () => {
    expect(await open().astia.volumeImages('0')).toEqual(files);
    list(first, second);
    expect(await listed()).toEqual([
      ['0', true, { astiaHas: false }],
      ['1', false, null]
    ]);
    expect(await open().astia.volumeImages('0')).toEqual(files);
  });

  test('does not go to a Volume of an old list', async () => {
    const used = open();
    await listed(used);
    // This list has the book as a Volume of its own.
    list(first, second);
    const late = open();
    expect((await listed(late)).map(([id]) => id)).toContain('sshy-300');
    await used.astia.volumeImages('0');
    await expect(late.astia.volumeImages('sshy-300')).rejects.toThrow(
      'book in use'
    );
    expect((await listed(late)).map(([id]) => id)).toEqual(['0', '1']);
  });

  test('gives the same reason while SSHY is down', async () => {
    list(first, second);
    const sources = open();
    await listed(sources);
    sshy.down = true;
    const opening = expect(sources.astia.volumeImages('sshy-300'));
    await opening.rejects.toThrow('SSHY is down');
    await listed(sources);
    const again = expect(sources.astia.volumeImages('sshy-300'));
    await again.rejects.toThrow('SSHY is down');
  });
});
