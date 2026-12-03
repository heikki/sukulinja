// Tests the resolution after a new Astia scan of a Volume. The resolution
// leaves out the pins on the replaced filming.

import type { Database } from 'bun:sqlite';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { MemoryAstia } from '@/server/books/testing';
import { juvaAstia, rippiCitation as citation } from '@/server/books/testing';

import { churchBookRefOf } from './record';
import { citing, convertAt, scansOf } from './test-pins';

let dir = '';
let db: Database = citing([]);

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'rescanned-'));
  db = citing([]);
});
afterEach(async () => {
  db.close();
  await rm(dir, { recursive: true, force: true });
});

function scans(astia: MemoryAstia) {
  return scansOf(dir, db, { astia });
}

// The reference of the citation, in the dataset that cites it.
function refOf(c: { page: string; text: string }) {
  const cited = db.query('SELECT 1 FROM citations WHERE page = ?').get(c.page);
  if (cited === null) {
    db.run(
      "INSERT INTO citations (scope_type, scope_id, page, text) VALUES ('person', 1, ?, ?)",
      [c.page, c.text]
    );
  }
  return churchBookRefOf(c.page, c.text)!;
}

async function linksOf(c: { page: string; text: string }, astia: MemoryAstia) {
  const resolved = await scans(astia).resolveRef(refOf(c));
  return 'links' in resolved ? resolved.links : resolved;
}

// The Juva archive of Astia. juva-1 and juva-2 have a new filming, and the app
// has their new lists.
async function rescanned(astia: MemoryAstia) {
  for (const id of ['juva-1', 'juva-2']) {
    astia.rescan(id, 20);
    // eslint-disable-next-line no-await-in-loop -- two Volumes
    await astia.refreshImages(id);
  }
}

test('pins made on a filming Astia has replaced are left out', async () => {
  const astia = juvaAstia();
  const placed = citation(5000, '1790 - 1796', 12);
  const neighbour = citation(9000, '1790 - 1796', 15);
  await convertAt(scans(astia), refOf(placed), {
    volumeId: 'juva-1',
    image: 7
  });
  // The count starts from the Page pin of the Conversion.
  expect(await linksOf(neighbour, astia)).toEqual([
    expect.objectContaining({ image: 10, certainty: 'estimated' })
  ]);
  await rescanned(astia);
  // Both count from the usual numbering of the Book again.
  expect(await linksOf(placed, astia)).toEqual([
    expect.objectContaining({
      volumeId: 'juva-1',
      image: 12,
      certainty: 'estimated',
      from: 'numbering'
    })
  ]);
  expect(await linksOf(neighbour, astia)).toEqual([
    expect.objectContaining({ image: 15, from: 'numbering' })
  ]);
});

test("a Reference pin made on a replaced filming is left out, the Record range it set isn't", async () => {
  const astia = juvaAstia();
  const placed = citation(5000, '1790 - 1796', null);
  await convertAt(scans(astia), refOf(placed), {
    volumeId: 'juva-2',
    image: 3
  });
  await rescanned(astia);
  expect(await linksOf(placed, astia)).toEqual([
    expect.objectContaining({
      volumeId: 'juva-2',
      precision: 'volume',
      certainty: 'estimated'
    })
  ]);
});

test('a Discard on a Volume found re-scanned is refused until switched', async () => {
  const astia = juvaAstia();
  const placed = citation(5000, '1790 - 1796', 12);
  const app = scans(astia);
  await convertAt(app, refOf(placed), { volumeId: 'juva-1', image: 7 });
  astia.rescan('juva-1', 20);
  // The new scan is not known yet, so a change still goes through.
  expect(
    await convertAt(app, refOf(placed), { volumeId: 'juva-1', image: 8 })
  ).toHaveProperty('resolution.links');
  await astia.peekImages('juva-1');
  const refused = {
    rejected:
      'Astia has re-scanned this Volume. It can be changed once switched to the new filming.'
  };
  // The citable check refuses the Conversion (books/images.ts).
  expect(
    await app.discardRef(refOf(placed), { volumeId: 'juva-1', image: 8 })
  ).toEqual(refused);
  await astia.refreshImages('juva-1');
  expect(
    await convertAt(app, refOf(placed), { volumeId: 'juva-1', image: 9 })
  ).toHaveProperty('resolution.links');
});
