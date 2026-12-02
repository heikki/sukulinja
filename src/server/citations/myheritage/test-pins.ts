// Test support for the pins: references, Matches, and an Astia that lists the
// file ids that a test gives.

import { join } from 'node:path';

import type { Box } from '@/common/types';

import { openDb } from '../../datasets/db';
import type { Astia } from '../astia/astia';
import { memoryAstia } from '../astia/memory-astia';
import { memoryParishes } from '../astia/parishes';
import type { Parishes } from '../astia/parishes';
import { JUVA, VOLUMES } from '../astia/test-parish';
import { openImages } from '../images';
import type { ImageSizeOf } from '../images';
import type { Pins } from '../volume-facts';
import { openVolumeFacts } from '../volume-facts';
import type { ChurchBookRef } from './record';
import { openScanFolder } from './scans';
import type { Scans } from './scans';
import type { Match } from './vision/matcher';

// In pixels of the full-size Image.
export const BOX = { left: 100, top: 400, width: 500, height: 50 };

// The size of every Image, when a test needs a size.
export const SIZE = { width: 1000, height: 1000 };

// The Box in fractions of an Image of SIZE.
function fractionsOf(box: Box) {
  return {
    left: box.left / SIZE.width,
    top: box.top / SIZE.height,
    width: box.width / SIZE.width,
    height: box.height / SIZE.height
  };
}

// A rippikirja reference to the record, on the page if given.
export function ref(recordId: number | null, page: number | null = null) {
  const item = recordId ?? 'none';
  const book: ChurchBookRef = {
    url: `https://www.myheritage.fi/research/collection-10509/x?itemId=${item}`,
    collection: '10509',
    parish: 'Juva',
    kind: 'rippi',
    years: { from: 1790, to: 1796 },
    page,
    places: [],
    recordId,
    name: null,
    date: null,
    household: null,
    named: []
  };
  return book;
}

// The database of a dataset with one citation of each given page. Each citation
// has its own person.
export function citing(
  pages: Array<string | { page: string; text?: string | null }>,
  path = ':memory:'
) {
  const db = openDb(path);
  const insert = db.prepare(
    `INSERT INTO citations (scope_type, scope_id, page, text, sort_order)
     VALUES ('person', ?, ?, ?, 0)`
  );
  pages.forEach((p, i) => {
    const { page, text = null } = typeof p === 'string' ? { page: p } : p;
    insert.run(i + 1, page, text);
  });
  return db;
}

// The Astia, the parishes and the Image sizes of a data folder. The default
// parishes are the starting parishes.
interface FolderOptions {
  astia: Astia;
  parishes?: Parishes;
  sizeOf?: ImageSizeOf;
}

// The scans of a data folder, on its Volume facts.
export function scanFolder(
  folder: string,
  { astia, parishes = memoryParishes(), sizeOf }: FolderOptions
) {
  return openScanFolder(openVolumeFacts(folder, { astia }), {
    astia,
    parishes,
    images: openImages({ astia, parishes, sizeOf })
  });
}

// The Scans of a dataset on a data folder.
export function scansOf(
  folder: string,
  db: ReturnType<typeof openDb>,
  options: FolderOptions
) {
  return scanFolder(folder, options).scans(db);
}

// The references of a dataset, in the form that the rest of the Citations code
// uses.
export function referencesFor(
  folder: string,
  db: ReturnType<typeof openDb>,
  options: FolderOptions
) {
  return scanFolder(folder, options).references(db);
}

// A Match the vision model confirmed at BOX, on an Image of SIZE.
export function match(volumeId: string, image: number): Match {
  return {
    confirmed: true,
    volumeId,
    volume: volumeId,
    image,
    box: fractionsOf(BOX)
  };
}

// An Astia that lists the file ids of each Volume from `lists`. A Volume that
// `lists` leaves out has no file ids, so pins there save no file id.
export function listedAstia(lists: () => Record<string, string[]>): Astia {
  return {
    ...memoryAstia({}),
    volumeImages: (volumeId) => Promise.resolve(lists()[volumeId] ?? []),
    cachedImages: (volumeId) => Promise.resolve(lists()[volumeId] ?? null)
  };
}

// The Volumes a–y of the Juva archive, with 50 Images each. Volume a is the
// Book that the rippikirja references (ref) cite. It has a Page pin and a
// Record range in BASE. BASE is the set of pins of the data folder at the start
// of most tests. Volume b is another Book.
export const LABELS = {
  a: 'I Aa:1 Pää- ja rippikirjat (1790-1796)',
  b: 'I Aa:2 Pää- ja rippikirjat (1797-1803)',
  c: 'I Ab:1 Lastenkirjat (1790-1796)',
  d: 'I Aa:3 Pää- ja rippikirjat (1804-1810)',
  x: 'I Aa:4 Pää- ja rippikirjat (1811-1817)',
  y: 'I Aa:5 Pää- ja rippikirjat (1818-1824)'
};

export function pinsParish() {
  return memoryAstia({
    [JUVA]: {
      volumes: Object.entries(LABELS).map(([id, label]) => ({
        id,
        label,
        images: 50
      }))
    }
  });
}

// The records that the tests save, each cited one time, and a reference with no
// Record number.
export const CITED = [150, 160, 12, 50, 250, 450, 650, 800, 5000, null].map(
  (r) => ref(r).url
);

export const BASE: Pins['volumes'] = {
  a: {
    title: 'I Aa:1',
    pages: [{ image: 10, pages: [20], fileId: 'a-f10' }],
    ranges: [{ from: 100, to: 200 }]
  }
};

// Writes the pins file of the data folder with `volumes`. The default is BASE.
export async function writeBase(folder: string, volumes = BASE) {
  const pins: Pins = { volumes, references: {} };
  await Bun.write(join(folder, 'pins.local.json'), JSON.stringify(pins));
}

// Saves a Conversion through the Scans at `target`, as the Citations do after
// the check that it is citable. The Box is BOX, unless `target` gives one. The
// Volume has the label from LABELS or from the Juva test parish.
export async function convertAt(
  scans: Scans,
  book: ChurchBookRef,
  target: { volumeId: string; image: number; box?: Box }
) {
  const { volumeId, image, box = BOX } = target;
  const labels: Record<string, string> = { ...LABELS, ...VOLUMES };
  const label = labels[volumeId] ?? volumeId;
  return await scans.convertRef(book, { volumeId, image, box }, label);
}
