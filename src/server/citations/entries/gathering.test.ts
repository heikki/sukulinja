// Tests the gathering of the Citations that the app made into Entries
// (ADR-0026), and the Roles that it finds from the tree. The tests write the
// rows of a dataset and call the gathering, as a Conversion does.

import type { Database } from 'bun:sqlite';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openDb } from '@/server/common/database/db';

import { entryJoinedAt, gatherEntries } from './gathering';
import type { GatheredAt } from './gathering';

let dir = '';

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'gathering-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

// Person 1 is the father of person 2. Persons 2 and 4 are the parents of
// person 3. Person 5 is not in the family.
// Each call opens a new database, so one test can open several.
let opened = 0;
function family() {
  opened += 1;
  const db = openDb(join(dir, `db-${opened}.sqlite`));
  db.run(
    `INSERT INTO persons (id, xref) VALUES
       (1, '@G@'), (2, '@F@'), (3, '@C@'), (4, '@M@'), (5, '@X@')`
  );
  db.run(
    `INSERT INTO families (id, xref, husband_id, wife_id) VALUES
       (1, '@F1@', 1, NULL), (2, '@F2@', 2, 4)`
  );
  db.run(
    'INSERT INTO family_children (family_id, person_id) VALUES (1, 2), (2, 3)'
  );
  db.run("INSERT INTO sources (id, xref, title) VALUES (1, '@S1@', 'Juva')");
  return db;
}

function entry(db: Database, id: number, image: number) {
  db.run(
    `INSERT INTO entries (id, source_id, page, event, text, volume_id, volume,
       image, file_id, box_left, box_top, box_width, box_height)
     VALUES (?, 1, 'p', 'CHR', 't', 'v', 'v', ?, 'f', 0, 0, 100, 20)`,
    [id, image]
  );
}

// Each row is the id, the person, the Entry and the Role of a Citation.
function cite(
  db: Database,
  rows: Array<[number, number, number, string | null]>
) {
  const insert = db.prepare(
    `INSERT INTO citations (id, scope_type, scope_id, entry_id, role)
     VALUES (?, 'person', ?, ?, ?)`
  );
  for (const row of rows) insert.run(...row);
}

// A Citation that a Conversion made: by hand, with a Box, and with no Entry.
function converted(db: Database, id: number, personId: number) {
  db.run(
    `INSERT INTO citations (id, scope_type, scope_id, source_id, page, event,
       text, link_volume_id, link_volume, link_image, link_file_id,
       link_box_left, link_box_top, link_box_width, link_box_height, link_by)
     VALUES (?, 'person', ?, 1, 'q', 'CHR', 'u', 'v', 'v', 9, 'f9', 0, 0,
       100, 20, 'hand')`,
    [id, personId]
  );
}

function roles(db: Database) {
  return db
    .query<{ id: number; role: string | null }, []>(
      'SELECT id, role FROM citations ORDER BY id'
    )
    .all();
}

test('a Conversion changes no Entry of another record (ADR-0038)', () => {
  const db = family();
  // A saved baptism, with the grandfather as a godparent with no Role.
  entry(db, 1, 1);
  cite(db, [
    [10, 3, 1, 'CHIL'],
    [11, 2, 1, 'FATH'],
    [12, 4, 1, 'MOTH'],
    [13, 1, 1, null]
  ]);
  // Two Entries with Boxes that overlap, which a person kept apart.
  entry(db, 2, 2);
  entry(db, 3, 2);
  cite(db, [
    [20, 5, 2, null],
    [21, 5, 3, null]
  ]);
  converted(db, 30, 5);

  gatherEntries(db, [30]);

  expect(roles(db).slice(0, 4)).toEqual([
    { id: 10, role: 'CHIL' },
    { id: 11, role: 'FATH' },
    { id: 12, role: 'MOTH' },
    { id: 13, role: null }
  ]);
  expect(db.query('SELECT id FROM entries ORDER BY id').all()).toEqual([
    { id: 1 },
    { id: 2 },
    { id: 3 },
    { id: 4 }
  ]);
  expect(
    db.query('SELECT entry_id FROM citations WHERE id = 30').get()
  ).toEqual({ entry_id: 4 });
});

test('a converted Citation joins an Entry with the same Box', () => {
  const db = family();
  db.run(
    `INSERT INTO entries (id, source_id, page, event, text, volume_id, volume,
       image, file_id, box_left, box_top, box_width, box_height)
     VALUES (1, 1, 'q', 'CHR', 'u', 'v', 'v', 9, 'f9', 0, 0, 100, 22)`
  );
  cite(db, [[10, 3, 1, 'CHIL']]);
  converted(db, 30, 2);

  gatherEntries(db, [30]);

  expect(db.query('SELECT entry_id FROM citations ORDER BY id').all()).toEqual([
    { entry_id: 1 },
    { entry_id: 1 }
  ]);
  expect(roles(db)).toEqual([
    { id: 10, role: 'CHIL' },
    { id: 30, role: 'FATH' }
  ]);
});

test('a converted Citation that joins an older Entry merges no other older Entry', () => {
  const db = family();
  // Entry 2 has the same values as the converted Citation. Entry 3 overlaps
  // it, and a person kept the two apart.
  for (const [id, height] of [
    [2, 20],
    [3, 22]
  ] as const) {
    db.run(
      `INSERT INTO entries (id, source_id, page, event, text, volume_id, volume,
         image, file_id, box_left, box_top, box_width, box_height)
       VALUES (?, 1, 'q', 'CHR', 'u', 'v', 'v', 9, 'f9', 0, 0, 100, ?)`,
      [id, height]
    );
  }
  cite(db, [
    [20, 1, 2, null],
    [21, 3, 3, 'CHIL']
  ]);
  converted(db, 30, 5);

  gatherEntries(db, [30]);

  expect(db.query('SELECT id FROM entries ORDER BY id').all()).toEqual([
    { id: 2 },
    { id: 3 }
  ]);
  expect(
    db.query('SELECT id, entry_id FROM citations ORDER BY id').all()
  ).toEqual([
    { id: 20, entry_id: 2 },
    { id: 21, entry_id: 3 },
    { id: 30, entry_id: 2 }
  ]);
});

// Entry 1 has another file, so another page. Entry 2 overlaps too little.
// Entry 3 is the first Entry with the same values that overlaps. Entry 4 has
// the same values as Entry 3, and its Box and text are exactly those of `at`.
// A person kept Entries 3 and 4 apart.
function joinable() {
  const db = family();
  db.run(
    "INSERT INTO sources (id, xref, title) VALUES (2, '@S2@', 'Kerimäki')"
  );
  db.run(
    `INSERT INTO entries (id, source_id, page, event, text, volume_id, volume,
       image, file_id, box_left, box_top, box_width, box_height)
     VALUES (1, 1, 'p0', 'CHR', 't', 'v', 'v', 9, 'f0', 0, 0, 100, 20),
       (2, 1, 'p', 'CHR', 't', 'v', 'v', 9, 'f', 0, 15, 100, 20),
       (3, 1, 'p', 'CHR', 't', 'v', 'v', 9, 'f', 0, 2, 100, 20),
       (4, 1, 'p', 'CHR', 't', 'v', 'v', 9, 'f', 0, 0, 100, 20)`
  );
  return db;
}

const at: GatheredAt = {
  sourceId: 1,
  page: 'p',
  event: 'CHR',
  text: 't',
  volumeId: 'v',
  volume: 'v',
  image: 9,
  fileId: 'f',
  box: { left: 0, top: 0, width: 100, height: 20 }
};

// The Entry that the gathering gives to a Citation with these values. The result
// is null for a new Entry.
function gatheredAt(db: Database, values: GatheredAt) {
  const { box } = values;
  db.run(
    `INSERT INTO citations (id, scope_type, scope_id, source_id, page, event,
       text, link_volume_id, link_volume, link_image, link_file_id,
       link_box_left, link_box_top, link_box_width, link_box_height, link_by)
     VALUES (30, 'person', 5, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'hand')`,
    [
      values.sourceId,
      values.page,
      values.event,
      values.text,
      values.volumeId,
      values.volume,
      values.image,
      values.fileId,
      box.left,
      box.top,
      box.width,
      box.height
    ]
  );
  const made = gatherEntries(db, [30]);
  const { id } = db
    .query<{ id: number }, []>('SELECT entry_id AS id FROM citations')
    .get()!;
  return made.has(id) ? null : id;
}

test('new Citations join an Entry with the same values in every column', () => {
  expect(entryJoinedAt(joinable(), at)).toBe(4);
  expect(gatheredAt(joinable(), at)).toBe(4);
});

test('else new Citations join the first Entry with an overlapping Box', () => {
  const other = { ...at, text: 'other' };
  expect(entryJoinedAt(joinable(), other)).toBe(3);
  expect(gatheredAt(joinable(), other)).toBe(3);
  const relabeled = { ...at, volume: 'w' };
  expect(entryJoinedAt(joinable(), relabeled)).toBe(3);
  expect(gatheredAt(joinable(), relabeled)).toBe(3);
});

test('new Citations get a new Entry when no Entry has their values', () => {
  const others: GatheredAt[] = [
    { ...at, event: 'BURI' },
    { ...at, sourceId: 2 }
  ];
  for (const values of others) {
    expect(entryJoinedAt(joinable(), values)).toBeNull();
    expect(gatheredAt(joinable(), values)).toBeNull();
  }
});

test('the tree gives the child and its parents, and no grandparent', () => {
  const db = family();
  entry(db, 1, 1);
  cite(db, [
    [10, 1, 1, null],
    [11, 2, 1, '10509:5001-F:ab'],
    [12, 3, 1, null],
    [13, 4, 1, null]
  ]);

  gatherEntries(db);

  expect(roles(db)).toEqual([
    { id: 10, role: null },
    { id: 11, role: 'FATH' },
    { id: 12, role: 'CHIL' },
    { id: 13, role: 'MOTH' }
  ]);
});

test('a child in two families gets its parents from the family in the Entry', () => {
  const db = family();
  // Person 3 is also the child of person 5, in a family with a lower id.
  db.run('UPDATE families SET husband_id = 5, wife_id = NULL WHERE id = 2');
  db.run(
    "INSERT INTO families (id, xref, husband_id, wife_id) VALUES (3, '@F3@', 2, 4)"
  );
  db.run('INSERT INTO family_children (family_id, person_id) VALUES (3, 3)');
  entry(db, 1, 1);
  cite(db, [
    [10, 2, 1, null],
    [11, 3, 1, null],
    [12, 4, 1, null]
  ]);

  gatherEntries(db);

  expect(roles(db)).toEqual([
    { id: 10, role: 'FATH' },
    { id: 11, role: 'CHIL' },
    { id: 12, role: 'MOTH' }
  ]);
});

test('a GEDCOM Role stays', () => {
  const db = family();
  entry(db, 1, 1);
  cite(db, [
    [10, 1, 1, 'GODP'],
    [11, 2, 1, null],
    [12, 3, 1, null]
  ]);

  gatherEntries(db);

  expect(roles(db)).toEqual([
    { id: 10, role: 'GODP' },
    { id: 11, role: 'FATH' },
    { id: 12, role: 'CHIL' }
  ]);
});
