// Tests Citations made in the app, through the Citations of the dataset. The
// tests make a Citation on an Astia Image, delete it, and read it back where
// the app shows Citations.

import type { Database } from 'bun:sqlite';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { NO_FIELDS } from '@/common/entries/events';
import type { EntryEvent } from '@/common/entries/events';
import type { CitationLinks, Link, VolumeCitation } from '@/common/types';

import { openDb } from '../datasets/db';
import { openAnnotations } from './annotations';
import { openAppCitations } from './app-citations';
import { fileId } from './astia/memory-astia';
import type { MemoryAstia } from './astia/memory-astia';
import { memoryParishes } from './astia/parishes';
import { juvaAstia, rippiCitation } from './astia/test-parish';
import { createCitations } from './citations';
import { CITATIONS_READ } from './entries';
import { OFFLOADED, openImages } from './images';
import type { ImageKept } from './images';
import { referencesFor } from './myheritage/test-pins';

let dir = '';
let astia: MemoryAstia = juvaAstia();

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'app-citations-'));
  astia = juvaAstia();
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

interface Cited {
  personId: number;
  page: string | null;
  text: string;
}

function cite(personId: number, c: { page: string | null; text: string }) {
  return { personId, ...c };
}

async function linesOf(lines: AsyncIterable<CitationLinks>) {
  const out: CitationLinks[] = [];
  for await (const line of lines) out.push(line);
  return out;
}

const BOX = { left: 100, top: 200, width: 500, height: 50 };

// The location of the row of each person, in the order of the list.
function placesOf(rows: VolumeCitation[] | null) {
  return rows!.map((r) => ({
    personId: r.personId,
    image: 'image' in r.link ? r.link.image : null,
    at: `${r.link.certainty} ${r.link.precision}`
  }));
}

// A dataset with the given citations, numbered from 1 in order. It has a person
// for each id up to `people`. The Images are 1000×800 pixels. This computer
// keeps each Image, unless `kept` says otherwise.
function withPeople(cited: Cited[], people = 3, kept?: ImageKept) {
  const db = openDb(join(dir, 'db.sqlite'));
  for (let id = 1; id <= people; id += 1) {
    db.run('INSERT INTO persons (id, xref) VALUES (?, ?)', [id, `@I${id}@`]);
  }
  const insert = db.prepare(
    `INSERT INTO citations (scope_type, scope_id, page, text, sort_order)
     VALUES ('person', ?, ?, ?, ?)`
  );
  for (const [i, c] of cited.entries()) {
    insert.run(c.personId, c.page, c.text, i);
  }
  async function sizeOf() {
    return await Promise.resolve({ width: 1000, height: 800 });
  }
  const references = referencesFor(dir, db, { astia, sizeOf });
  const images = openImages({
    astia,
    parishes: memoryParishes(),
    sizeOf,
    kept
  });
  return { db, citations: createCitations(db, { images, references }) };
}

// An entry on Image `image` of juva-1, as the Scan viewer gives it.
function entry(image: number, text: string | null = null) {
  return {
    volumeId: 'juva-1',
    image,
    fileId: fileId('juva-1', image, 'full'),
    box: BOX,
    event: 'RESI' as EntryEvent,
    fields: NO_FIELDS,
    ticked: [],
    text,
    role: null
  };
}

type Citations = ReturnType<typeof createCitations>;

// The Citation of the person for a new Entry at `e`, as the Scan viewer lists
// it, or the reason for a refusal.
async function citeFor(
  citations: Citations,
  personId: number,
  e: Omit<ReturnType<typeof entry>, 'role'> & { role: string | null }
) {
  const { text, role, ...at } = e;
  const made = await citations.entries.make(at, text, [{ personId, role }]);
  return made === null || 'rejected' in made ? made : made[0];
}

const JUVA_1 = 'I Aa:1 Pää- ja rippikirjat (1790-1796)';
const ENTRY_LINK: Link = {
  volumeId: 'juva-1',
  volume: JUVA_1,
  url: 'https://astia.narc.fi/uusiastia/viewer/?fileId=juva-1-f13&aineistoId=juva-1',
  precision: 'entry',
  image: 13,
  box: BOX,
  certainty: 'hand'
};

function sources(db: Database) {
  return db
    .query('SELECT id, xref, title, publisher FROM sources ORDER BY id')
    .all();
}

test('a Citation made in the app is stored with its Conversion, page and source', async () => {
  const { db, citations } = withPeople([
    cite(1, rippiCitation(5001, '1790 - 1796', 12))
  ]);

  const made = await citeFor(
    citations,
    2,
    entry(13, '  Baptism  12.3.1795 \n')
  );
  expect(made).toMatchObject({
    personId: 2,
    link: ENTRY_LINK,
    citation: {
      id: 2,
      source: JUVA_1,
      entry: 'Image\u00a013',
      page: ENTRY_LINK.url,
      text: 'Baptism 12.3.1795',
      churchBook: true,
      // The Box of its Entry. Everyone that cites the Entry shares it
      // (ADR-0026).
      recordKey: 'entry 1',
      entryId: 1
    }
  });
  expect(
    db
      .query(
        `SELECT scope_id, page, text, event, role, link_image,
           link_file_id, link_box_left, link_by, entry_id IS NOT NULL AS in_entry
         FROM ${CITATIONS_READ} WHERE id = 2`
      )
      .get()
  ).toEqual({
    scope_id: 2,
    page: ENTRY_LINK.url,
    text: 'Baptism 12.3.1795',
    // The entry of a rippikirja records a household.
    event: 'RESI',
    role: null,
    link_image: 13,
    link_file_id: 'juva-1-f13',
    link_box_left: BOX.left,
    link_by: 'hand',
    in_entry: 1
  });
  expect(sources(db)).toEqual([
    {
      id: 1,
      xref: '@ASTIA_JUVA_1@',
      title: JUVA_1,
      publisher: 'Kansallisarkisto, Astia'
    }
  ]);

  // A second Citation in the Volume cites its source. Another Volume gets its
  // own source.
  await citeFor(citations, 3, entry(14));
  await citeFor(citations, 3, {
    ...entry(2),
    volumeId: 'juva-2',
    fileId: 'juva-2-f2'
  });
  const sourceIds = db
    .query<{ source_id: number }, []>(
      `SELECT source_id FROM ${CITATIONS_READ} WHERE entry_id IS NOT NULL ORDER BY id`
    )
    .all()
    .map((r) => r.source_id);
  expect(sourceIds).toEqual([1, 1, 2]);
  expect(sources(db)).toHaveLength(2);
});

test("a Citation made in the app of another source's reference doesn't lend its source to the Volume", async () => {
  const { db, citations } = withPeople([
    cite(3, rippiCitation(5001, '1790 - 1796', 12))
  ]);
  db.run(
    "INSERT INTO sources (id, xref, title) VALUES (1, '@S1@', 'Suomi, kasteet, 1657-1890')"
  );
  db.run(
    `INSERT INTO citations (scope_type, scope_id, source_id, page,
       link_volume_id, link_volume, link_image, link_file_id, link_by)
     VALUES ('person', 1, 1, ?, 'juva-1', ?, 13, 'juva-1-f13', 'hand')`,
    [
      'https://www.myheritage.fi/research/collection-30233/x?itemId=7&action=showRecord',
      JUVA_1
    ]
  );

  await citeFor(citations, 2, entry(14));
  expect(sources(db)).toEqual([
    {
      id: 1,
      xref: '@S1@',
      title: 'Suomi, kasteet, 1657-1890',
      publisher: null
    },
    {
      id: 2,
      xref: '@ASTIA_JUVA_1@',
      title: JUVA_1,
      publisher: 'Kansallisarkisto, Astia'
    }
  ]);
});

test('a Citation is refused off its Image, or where the person already links it', async () => {
  const { citations } = withPeople([
    cite(1, rippiCitation(5001, '1790 - 1796', 12))
  ]);

  expect(await citeFor(citations, 9, entry(13))).toBeNull();
  expect(
    await citeFor(citations, 2, { ...entry(13), box: { ...BOX, width: 950 } })
  ).toEqual({
    rejected: 'The entry box must lie on the Image, in whole pixels.'
  });
  expect(
    await citeFor(citations, 2, { ...entry(13), fileId: 'juva-1-f12' })
  ).toEqual({ rejected: "That isn't the Image's file in Astia." });
  expect(await citeFor(citations, 2, { ...entry(13), image: 21 })).toEqual({
    rejected: 'The volume has images 1–20.'
  });
  expect(
    await citeFor(citations, 2, { ...entry(1), volumeId: 'elsewhere-1' })
  ).toEqual({ rejected: "That Volume isn't in this tree's church books." });

  // The reference of person 1 has an Estimate on Image 12.
  const already = { rejected: 'Their Citations already link this Image.' };
  expect(await citeFor(citations, 1, entry(12))).toEqual(already);
  expect(await citeFor(citations, 1, entry(13))).toMatchObject({ personId: 1 });
  expect(await citeFor(citations, 1, entry(13))).toEqual(already);
});

test('a Citation is deleted with its notes, and the source the app made with the last', async () => {
  const { db, citations } = withPeople([
    cite(1, rippiCitation(5001, '1790 - 1796', 12))
  ]);
  await citeFor(citations, 2, entry(13));
  await citeFor(citations, 3, entry(14));
  db.run(
    "INSERT INTO notes (owner_type, owner_id, text) VALUES ('citation', 2, 'Seen')"
  );

  expect(citations.uncite(99)).toBeNull();
  expect(citations.uncite(2)).toMatchObject({
    personId: 2,
    citation: { id: 2, entryId: expect.any(Number) as unknown }
  });
  expect(db.query('SELECT id FROM citations ORDER BY id').all()).toEqual([
    { id: 1 },
    { id: 3 }
  ]);
  expect(db.query('SELECT * FROM notes').all()).toEqual([]);
  expect(sources(db)).toHaveLength(1);
  expect(citations.uncite(3)).toHaveProperty('personId', 3);
  expect(sources(db)).toEqual([]);
  // An imported Citation can also be deleted (ADR-0021). Its source belongs to
  // the tree, so the source stays.
  db.run(
    "INSERT INTO sources (id, xref, title) VALUES (9, '@S9@', 'Rippikirja')"
  );
  db.run('UPDATE citations SET source_id = 9 WHERE id = 1');
  expect(citations.uncite(1)).toMatchObject({ citation: { entryId: null } });
  expect(db.query('SELECT id FROM citations').all()).toEqual([]);
  // The Entry goes with its last Citation (ADR-0026).
  expect(db.query('SELECT id FROM entries').all()).toEqual([]);
  expect(sources(db)).toMatchObject([{ id: 9 }]);
});

const ARCHIVE = 'Juvan seurakunnan arkisto';

// The Juva archive, with its Astia title.
function titledJuva() {
  return juvaAstia(ARCHIVE);
}

test('a Citation made in the app is read back with its Link converted', async () => {
  astia = titledJuva();
  const { citations } = withPeople([
    cite(1, { page: null, text: 'Family bible' }),
    cite(1, rippiCitation(5002, '1797 - 1803', 4)),
    cite(2, rippiCitation(5001, '1790 - 1796', 12))
  ]);
  await citeFor(citations, 1, entry(13, 'Baptism'));
  const asked = astia.asked.length;

  // It sorts among the church books by the years of its Volume.
  expect(citations.ofPerson(1).map((c) => [c.id, c.entryId !== null])).toEqual([
    [4, true],
    [2, false],
    [1, false]
  ]);
  const lines = await linesOf(citations.linksOf(1));
  expect(lines.find((l) => l.citationId === 4)).toEqual({
    citationId: 4,
    links: [{ ...ENTRY_LINK, archive: ARCHIVE }]
  });
  // The app reads its Link as stored, with no request to Astia about its
  // Volume.
  expect(astia.asked.slice(asked)).not.toContain('images juva-1');
  expect(placesOf(await citations.inVolume('juva-1'))).toEqual([
    { personId: 2, image: 12, at: 'estimated image' },
    { personId: 1, image: 13, at: 'hand entry' }
  ]);
  const rows = await citations.inVolume('juva-1');
  expect(rows.at(-1)!.link).toEqual({ ...ENTRY_LINK, archive: ARCHIVE });
});

test('an imported Citation of an Astia Image, with no reference, is read by its stored Link', async () => {
  const { db, citations } = withPeople([]);
  openAnnotations(db).insert(
    {
      scopeType: 'person',
      scopeId: 1,
      sourceId: null,
      sortOrder: 0,
      page: ENTRY_LINK.url,
      event: null,
      role: null,
      quality: null,
      dataDate: null,
      text: null
    },
    {
      link: {
        volumeId: 'juva-1',
        volume: JUVA_1,
        image: 13,
        fileId: 'juva-1-f13',
        box: BOX,
        by: 'hand'
      }
    }
  );

  expect(citations.ofPerson(1)).toMatchObject([
    { churchBook: true, entryId: null }
  ]);
  expect(await linesOf(citations.linksOf(1))).toEqual([
    { citationId: 1, links: [ENTRY_LINK] }
  ]);
  expect(placesOf(await citations.inVolume('juva-1'))).toEqual([
    { personId: 1, image: 13, at: 'hand entry' }
  ]);
});

test('an Entry is moved in its Volume by editing it, and refuses a Conversion', async () => {
  const { db, citations } = withPeople([
    cite(2, rippiCitation(5001, '1790 - 1796', 12))
  ]);
  const made = (await citeFor(citations, 1, entry(13))) as VolumeCitation;
  const entryId = made.citation.entryId!;
  const moved = { left: 50, top: 60, width: 400, height: 40 };

  expect(
    await citations.convert(2, { volumeId: 'juva-1', image: 14, box: moved })
  ).toEqual({ rejected: 'An entry is moved by editing it.' });
  const to = { ...entry(14), box: moved };
  expect(await citations.entries.edit(entryId, { at: to })).toMatchObject([
    {
      link: {
        ...ENTRY_LINK,
        url: ENTRY_LINK.url.replace('f13', 'f14'),
        image: 14,
        box: moved
      }
    }
  ]);
  expect(
    db
      .query(
        `SELECT page, link_image, entry_id IS NOT NULL AS in_entry FROM ${CITATIONS_READ}
         WHERE id = 2`
      )
      .get()
  ).toEqual({
    page: ENTRY_LINK.url.replace('f13', 'f14'),
    link_image: 14,
    in_entry: 1
  });

  expect(
    await citations.entries.edit(entryId, {
      at: { ...to, volumeId: 'juva-2', image: 2, fileId: 'juva-2-f2' }
    })
  ).toEqual({ rejected: 'An entry stays in its Volume.' });
  // A Discard is for the Box of a reference. This Citation must be deleted
  // instead.
  expect(
    await citations.discard(2, { volumeId: 'juva-1', image: 14 })
  ).toBeNull();
});

test("a Volume's source is found by its record, whatever cites it", async () => {
  astia = titledJuva();
  const { db, citations } = withPeople([
    cite(3, rippiCitation(5001, '1790 - 1796', 12))
  ]);
  // The source comes back under another xref, and a converted Citation with an
  // original page cites it.
  db.run(
    "INSERT INTO sources (id, xref, title, publisher) VALUES (1, '@S7@', ?, 'Kansallisarkisto, Astia')",
    [`${ARCHIVE}, ${JUVA_1}`]
  );
  db.run(
    `INSERT INTO citations (scope_type, scope_id, source_id, page,
       link_volume_id, link_volume, link_image, link_file_id, link_by)
     VALUES ('person', 1, 1, ?, 'juva-1', ?, 13, 'juva-1-f13', 'hand')`,
    [
      'https://www.myheritage.fi/research/collection-10509/x?itemId=5001&action=showRecord',
      JUVA_1
    ]
  );

  await citeFor(citations, 2, entry(14));
  await citeFor(citations, 3, entry(15));
  expect(sources(db)).toHaveLength(1);
  const cited = db
    .query(
      `SELECT DISTINCT source_id AS id FROM ${CITATIONS_READ} WHERE entry_id IS NOT NULL`
    )
    .all();
  expect(cited).toEqual([{ id: 1 }]);
});

test("with no references, the Volumes cited give the dataset's parishes", async () => {
  astia = titledJuva();
  const { db, citations } = withPeople([
    cite(3, rippiCitation(5001, '1790 - 1796', 12))
  ]);
  await citeFor(citations, 1, entry(13));
  // As if every reference was converted, only Citations of Images are left.
  db.run('DELETE FROM citations WHERE entry_id IS NULL');
  expect(await linesOf(citations.linksOf(1))).toEqual([
    { citationId: 2, links: [{ ...ENTRY_LINK, archive: ARCHIVE }] }
  ]);
  const made = (await citeFor(citations, 2, entry(14))) as VolumeCitation;
  expect(made).toMatchObject({
    personId: 2,
    link: { image: 14, archive: ARCHIVE }
  });
  expect(
    await citations.entries.edit(made.citation.entryId!, { at: entry(15) })
  ).toMatchObject([{ link: { image: 15, archive: ARCHIVE } }]);
});

test("a Volume's source is titled by its archive, so another parish's Volume of the same label gets its own", () => {
  const db = openDb(join(dir, 'db.sqlite'));
  db.run("INSERT INTO persons (id, xref) VALUES (1, '@I1@')");
  const made = openAppCitations(db);
  const at = { personId: 1, volume: JUVA_1, image: 1, box: BOX, text: null };
  made.create({ ...at, volumeId: 'juva-5', fileId: 'f1', archive: ARCHIVE });
  made.create({
    ...at,
    volumeId: 'mikkeli-5',
    fileId: 'f2',
    archive: 'Mikkelin seurakunnan arkisto'
  });
  // Without its archive, the label of a Volume alone does not find the source
  // of another Volume.
  made.create({ ...at, volumeId: 'pieksamaki-5', fileId: 'f3', archive: null });
  expect(sources(db)).toEqual([
    {
      id: 1,
      xref: '@ASTIA_JUVA_5@',
      title: `${ARCHIVE}, ${JUVA_1}`,
      publisher: 'Kansallisarkisto, Astia'
    },
    {
      id: 2,
      xref: '@ASTIA_MIKKELI_5@',
      title: `Mikkelin seurakunnan arkisto, ${JUVA_1}`,
      publisher: 'Kansallisarkisto, Astia'
    },
    {
      id: 3,
      xref: '@ASTIA_PIEKSAMAKI_5@',
      title: JUVA_1,
      publisher: 'Kansallisarkisto, Astia'
    }
  ]);
});

test("a Citation of a baptism keeps the person's Role in the entry, and refuses another kind's", async () => {
  const { db, citations } = withPeople([
    cite(1, rippiCitation(5001, '1790 - 1796', 12))
  ]);
  const baptisms = { ...entry(3), volumeId: 'juva-3', fileId: 'juva-3-f3' };
  baptisms.event = 'CHR';

  expect(
    await citeFor(citations, 2, { ...baptisms, role: 'FATH' })
  ).toMatchObject({ personId: 2 });
  expect(
    db.query(`SELECT event, role FROM ${CITATIONS_READ} WHERE id = 2`).get()
  ).toEqual({ event: 'CHR', role: 'FATH' });
  // A marriage Role in a baptism, or any Role in a household line.
  const refused = { rejected: "That isn't a Role in this kind of entry." };
  expect(await citeFor(citations, 3, { ...baptisms, role: 'HUSB' })).toEqual(
    refused
  );
  expect(await citeFor(citations, 3, { ...entry(13), role: 'CHIL' })).toEqual(
    refused
  );
});

test("an Image an offloaded Volume doesn't keep is cited neither by a new Entry nor by a Conversion", async () => {
  async function notKept({ image }: { image: number }) {
    return await Promise.resolve(image !== 13);
  }
  const { citations } = withPeople(
    [cite(1, rippiCitation(5001, '1790 - 1796', 12))],
    3,
    notKept
  );
  expect(await citeFor(citations, 2, { ...entry(13), role: null })).toEqual({
    rejected: OFFLOADED
  });
  expect(
    await citations.convert(1, { volumeId: 'juva-1', image: 13, box: BOX })
  ).toEqual({ rejected: OFFLOADED });
  // An Image that it keeps can be cited.
  expect(
    await citations.convert(1, { volumeId: 'juva-1', image: 14, box: BOX })
  ).toHaveProperty('resolution');
});
