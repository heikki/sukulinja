// Tests that a converted reference becomes a Citation of its Image (ADR-0016).
// The test saves a Conversion through the Citations of a dataset, as the Scan
// viewer does, and reads the dataset.

import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openDb } from '@/server/common/database/db';

import { memoryParishes } from './astia/parishes';
import { juvaAstia, rippiCitation, VOLUMES } from './astia/test-parish';
import { createCitations } from './citations';
import { CITATIONS_READ } from './entries';
import { openImages } from './images';
import { referencesFor } from './myheritage/test-pins';

let dir = '';

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'conversion-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const BOX = { left: 100, top: 200, width: 500, height: 50 };
const MOVED = { left: 50, top: 60, width: 400, height: 40 };

// Persons 1–3. The first two cite record 5001 under the MyHeritage source, and
// the third cites record 5002. The Images are 1000×800 pixels.
function dataset() {
  const db = openDb(join(dir, 'db.sqlite'));
  db.run(
    "INSERT INTO sources (id, xref, title) VALUES (1, '@S1@', 'Suomalaiset rippi- ja lastenkirjat, 1657-1915')"
  );
  const insert = db.prepare(
    `INSERT INTO citations (scope_type, scope_id, source_id, page, text, sort_order)
     VALUES ('person', ?, 1, ?, ?, 0)`
  );
  for (const [person, record] of [
    [1, 5001],
    [2, 5001],
    [3, 5002]
  ] as const) {
    db.run('INSERT INTO persons (id, xref) VALUES (?, ?)', [
      person,
      `@I${person}@`
    ]);
    const c = rippiCitation(record, '1790 - 1796', 12);
    insert.run(person, c.page, c.text);
  }
  const astia = juvaAstia();
  async function sizeOf() {
    return await Promise.resolve({ width: 1000, height: 800 });
  }
  const references = referencesFor(dir, db, { astia, sizeOf });
  const images = openImages({ astia, parishes: memoryParishes(), sizeOf });
  return { db, citations: createCitations(db, { images, references }) };
}

interface Row {
  id: number;
  source: string;
  text: string | null;
  page: string | null;
  link_image: number | null;
  in_entry: number;
}

function rows(db: ReturnType<typeof openDb>) {
  return db
    .query<Row, []>(
      `SELECT c.id, s.title AS source, c.text, c.page, c.link_image,
         c.entry_id IS NOT NULL AS in_entry
       FROM ${CITATIONS_READ} c JOIN sources s ON s.id = c.source_id ORDER BY c.id`
    )
    .all();
}

test('a Conversion converts every citation of the record', async () => {
  const { db, citations } = dataset();
  // The MyHeritage EVEN and ROLE, which are not GEDCOM values.
  db.run("UPDATE citations SET event = 'Record', role = '10509:5001-:ab'");
  await citations.convert(1, { volumeId: 'juva-1', image: 13, box: BOX });

  const converted = {
    source: VOLUMES['juva-1'],
    text: 'Matti Esimerkki\nKirja: Rippikirja, 1790 - 1796\nHallintoalue: Juva\nSivu: 12',
    // It cites the Image now (ADR-0039).
    page: 'https://astia.narc.fi/uusiastia/viewer/?fileId=juva-1-f13&aineistoId=juva-1',
    link_image: 13,
    in_entry: 1
  };
  // Both cite one Entry, and the Entry holds the Box (ADR-0026).
  expect(
    db.query('SELECT DISTINCT entry_id FROM citations WHERE id IN (1, 2)').all()
  ).toEqual([{ entry_id: 1 }]);
  // The Entry keeps the page number the reference gave.
  expect(db.query('SELECT book_page FROM entries').all()).toEqual([
    { book_page: 12 }
  ]);
  const [first, second, other] = rows(db);
  expect(first).toEqual({ id: 1, ...converted });
  expect(second).toEqual({ id: 2, ...converted });
  expect(other).toMatchObject({
    id: 3,
    source: 'Suomalaiset rippi- ja lastenkirjat, 1657-1915',
    link_image: null,
    in_entry: 0
  });
  // The entry of a rippikirja records a household: RESI, with no Role.
  expect(
    db.query(`SELECT event, role FROM ${CITATIONS_READ} ORDER BY id`).all()
  ).toEqual([
    { event: 'RESI', role: null },
    { event: 'RESI', role: null },
    { event: 'Record', role: '10509:5001-:ab' }
  ]);
  // It is not a reference now. It is a Citation of its Image, and it keeps its
  // Box.
  expect(citations.ofPerson(1)).toMatchObject([
    {
      reference: null,
      entry: 'Image 13',
      referenceEntry: 'p. 12',
      record: null
    }
  ]);
  expect(await citations.volumeChoices(1)).toBeNull();
  // An edit moves its Entry for all its Citations (ADR-0026). A Conversion does
  // not move it.
  expect(
    await citations.convert(1, { volumeId: 'juva-1', image: 14, box: MOVED })
  ).toEqual({ rejected: 'An entry is moved by editing it.' });
  const at = { volumeId: 'juva-1', image: 14, fileId: 'juva-1-f14' };
  expect(
    await citations.entries.edit(1, { at: { ...at, box: MOVED } })
  ).toHaveLength(2);
  expect(rows(db).map((r) => r.link_image)).toEqual([14, 14, null]);
  // No import brings it back now (ADR-0021), so a person can delete it.
  expect(citations.uncite(1)).toMatchObject({ citation: { id: 1 } });
});

test('confirming a Match converts it', async () => {
  const { db, citations } = dataset();
  db.run(
    `UPDATE citations SET link_volume_id = 'juva-1', link_volume = ?,
       link_image = 13, link_file_id = 'juva-1-f13', link_box_left = 100,
       link_box_top = 200, link_box_width = 500, link_box_height = 50,
       link_by = 'vision'
     WHERE id = 3`,
    [VOLUMES['juva-1']]
  );
  await citations.convert(3, { volumeId: 'juva-1', image: 13, box: BOX });
  expect(rows(db).at(-1)).toMatchObject({
    source: VOLUMES['juva-1'],
    link_image: 13,
    in_entry: 1
  });
});
