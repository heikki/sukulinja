// Tests the migration of the database of a dataset when it opens (ADR-0018). A
// database of the oldest migrated schema ends with the tables of a new database
// and with its old rows. A failed step leaves the database as it was.

import { Database } from 'bun:sqlite';
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openDb, OutdatedDatasetError, SCHEMA_VERSION } from './db';
import { migrate, OLDEST_MIGRATED, versionOf } from './migrations';
import type { Migration } from './migrations';

const OLDEST_SQL = readFileSync(
  join(import.meta.dir, `schema-${OLDEST_MIGRATED}.sql`),
  'utf8'
);

let dir = '';
let path = '';

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'migrations-'));
  path = join(dir, 'db.sqlite');
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function runAll(db: Database, sql: string) {
  for (const stmt of sql.split(';').map((s) => s.trim())) {
    if (stmt !== '') db.run(stmt);
  }
}

// A database from the oldest migrated schema, at `version`.
function oldest(version = OLDEST_MIGRATED) {
  const db = new Database(path, { create: true });
  db.run('PRAGMA foreign_keys = ON;');
  runAll(db, OLDEST_SQL);
  db.run(`PRAGMA user_version = ${version};`);
  return db;
}

// Fills the data that the app makes in a dataset, and a small part of the tree.
function fill(db: Database) {
  runAll(
    db,
    `
    INSERT INTO meta (key, value) VALUES ('display_name', 'Ylöset');
    INSERT INTO persons (id, xref, uid) VALUES (1, '@I1@', 'u1'), (2, '@I2@', 'u2');
    INSERT INTO names (person_id, full_text, given, surname)
      VALUES (1, 'Liisa /Esimerkki/', 'Liisa', 'Esimerkki');
    INSERT INTO sources (id, xref, title) VALUES (1, '@S1@', 'Juva rippikirja');
    INSERT INTO entries (id, source_id, page, event, volume_id, volume,
      image, file_id, box_left, box_top, box_width, box_height, date)
      VALUES (1, 1, 'https://astia.fi/x', 'BAPM', 'v1', 'Rippikirja', 12,
        'f1', 10, 20, 30, 40, '3 MAR 1850');
    INSERT INTO citations (id, scope_type, scope_id, link_by, added_in_app,
      entry_id)
      VALUES (1, 'person', 1, NULL, 1, 1);
    INSERT INTO facts (id, scope_type, scope_id, tag)
      VALUES (1, 'person', 1, 'BIRT');
    INSERT INTO fact_citations (fact_id, citation_id) VALUES (1, 1);
    INSERT INTO listed_books (volume_id, archive_id) VALUES ('v2', 'a1');
    INSERT INTO media (id, file_path, format, original_path)
      VALUES (1, 'media/a.jpg', 'image/jpeg', 'a.jpg');
    INSERT INTO media_links (media_id, scope_type, scope_id, crop_top,
      crop_left, crop_width, crop_height, added_in_app)
      VALUES (1, 'person', 2, 1, 2, 3, 4, 1);
    INSERT INTO reminders (text, person_id, created_at)
      VALUES ('Etsi kuolinpäivä', 1, '2026-11-11');
    INSERT INTO changes (at, what, who, person_id, citation_id)
      VALUES ('2026-11-11', '{"kind":"cited"}', 'Liisa Esimerkki', 1, 1);
  `
  );
}

function tablesOf(db: Database) {
  return db
    .query<{ name: string }, []>(
      `SELECT name FROM sqlite_master WHERE type = 'table'
         AND name NOT LIKE 'sqlite_%' ORDER BY name`
    )
    .all()
    .map((t) => t.name);
}

// The SQL as written, without comments, IF NOT EXISTS and spaces.
function normalized(sql: string) {
  return sql
    .replace(/--[^\n]*/gu, '')
    .replace(/IF NOT EXISTS/giu, '')
    .replace(/\s+/gu, ' ')
    .replace(/\s*(?<mark>[(),])\s*/gu, '$<mark>')
    .trim();
}

// The CHECKs of a table. No PRAGMA gives them.
function checksOf(sql: string) {
  const s = normalized(sql);
  const out: string[] = [];
  for (
    let at = s.indexOf('CHECK(');
    at !== -1;
    at = s.indexOf('CHECK(', at + 1)
  ) {
    let depth = 0;
    let end = at + 'CHECK'.length;
    for (; end < s.length; end++) {
      if (s[end] === '(') depth++;
      if (s[end] === ')' && --depth === 0) break;
    }
    out.push(s.slice(at, end + 1));
  }
  return out.sort();
}

// The tables, columns, keys, indexes and CHECKs, as SQLite reads them.
function shapeOf(db: Database) {
  function sqlOf(name: string) {
    return db
      .query<{ sql: string | null }, [string]>(
        'SELECT sql FROM sqlite_master WHERE name = ?'
      )
      .get(name)!.sql;
  }
  return tablesOf(db).map((table) => ({
    table,
    columns: db.query(`PRAGMA table_info(${table})`).all(),
    foreignKeys: db.query(`PRAGMA foreign_key_list(${table})`).all(),
    indexes: db
      .query<{ name: string }, []>(`PRAGMA index_list(${table})`)
      .all()
      .map((i) => ({
        ...i,
        columns: db.query(`PRAGMA index_xinfo(${i.name})`).all(),
        sql: normalized(sqlOf(i.name) ?? '')
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    checks: checksOf(sqlOf(table) ?? '')
  }));
}

function rowsOf(db: Database, table: string) {
  return db.query(`SELECT * FROM ${table} ORDER BY rowid`).all();
}

// A row with only the remaining columns.
function only(row: unknown, kept: Set<string>) {
  if (typeof row !== 'object' || row === null) return row;
  return Object.fromEntries(Object.entries(row).filter(([n]) => kept.has(n)));
}

describe('a database of the oldest schema migrated', () => {
  test('has the tables a new one has', () => {
    oldest().close();
    const migrated = openDb(path);
    const fresh = openDb(':memory:');
    expect(shapeOf(migrated)).toEqual(shapeOf(fresh));
    migrated.close();
    fresh.close();
  });

  test('keeps every row, and what the app made', () => {
    const before = oldest();
    fill(before);
    const had = tablesOf(before).map((table) => ({
      table,
      rows: rowsOf(before, table)
    }));
    before.close();
    const migrated = openDb(path);
    // Only the columns of both databases. A step can add columns, or drop a
    // column that only repeats the others.
    for (const { table, rows } of had) {
      const kept = new Set(
        migrated
          .query<{ name: string }, []>(`PRAGMA table_info(${table})`)
          .all()
          .map((c) => c.name)
      );
      const names = Object.keys(rows[0] ?? {}).filter((n) => kept.has(n));
      const columns = names.length === 0 ? '*' : names.join(', ');
      const now = migrated
        .query(`SELECT ${columns} FROM ${table} ORDER BY rowid`)
        .all();
      const was = rows.map((row) => only(row, kept));
      expect({ table, rows: now }).toEqual({ table, rows: was });
    }
    expect(versionOf(migrated)).toBe(SCHEMA_VERSION);
    migrated.close();
  });
});

describe('schema 15', () => {
  test("lets a Reminder be on nothing, and hands out no deleted one's id", () => {
    const before = oldest();
    fill(before);
    before.run(
      "INSERT INTO reminders (id, text, person_id, created_at) VALUES (7, 'Pois', 1, '2026-11-12')"
    );
    before.run('DELETE FROM reminders WHERE id = 7');
    before.close();
    const migrated = openDb(path);
    const { id } = migrated
      .query<{ id: number }, []>(
        "INSERT INTO reminders (text, created_at) VALUES ('Muista', '2026-11-25') RETURNING id"
      )
      .get()!;
    expect(id).toBe(8);
    migrated.close();
  });
});

describe('schema 16', () => {
  test("keeps a Tag a Tag by its Box, and hands out no deleted link's id", () => {
    const before = oldest();
    fill(before);
    before.run(
      "INSERT INTO media_links (id, media_id, scope_type, scope_id) VALUES (9, 1, 'person', 1)"
    );
    before.run('DELETE FROM media_links WHERE id = 9');
    before.close();
    const migrated = openDb(path);
    // The Box of person 2 is still their one Tag in the Photo.
    expect(() =>
      migrated.run(
        "INSERT INTO media_links (media_id, scope_type, scope_id, crop_top, crop_left, crop_width, crop_height) VALUES (1, 'person', 2, 5, 6, 7, 8)"
      )
    ).toThrow(/UNIQUE/u);
    const { id } = migrated
      .query<{ id: number }, []>(
        "INSERT INTO media_links (media_id, scope_type, scope_id) VALUES (1, 'person', 2) RETURNING id"
      )
      .get()!;
    expect(id).toBe(10);
    migrated.close();
  });
});

describe('schema 17', () => {
  test('keeps what a converted reference said on its Entry, and gives a reference its page back', () => {
    const before = oldest();
    fill(before);
    const rippi =
      'https://www.myheritage.fi/research/collection-10509/x?itemId=5&action=showRecord';
    const index =
      'https://www.myheritage.fi/research/collection-30233/x?itemId=7&action=showRecord';
    runAll(
      before,
      `
      INSERT INTO entries (id, volume_id, volume, image, file_id, box_left,
        box_top, box_width, box_height, text)
        VALUES
        (2, 'v1', 'Rippikirja', 13, 'f2', 1, 2, 3, 4,
          'Liisa Esimerkki\nKirja: Rippikirja\nSivu: 47'),
        (3, 'v1', 'Rippikirja', 14, 'f3', 1, 2, 3, 4,
          'Liisa Esimerkki\nSyntymä: 1. Maalis 1850\nRistiäiset: 3. Maalis 1850 - Juva, Mikkeli, Finland');
      INSERT INTO citations (id, scope_type, scope_id, entry_id, original_page)
        VALUES (2, 'person', 1, 2, '${rippi}'), (3, 'person', 1, 3, '${index}');
      INSERT INTO citations (id, scope_type, scope_id, page, original_page,
        link_volume_id, link_volume, link_image, link_file_id, link_by)
        VALUES (4, 'person', 2, 'https://astia.narc.fi/uusiastia/viewer/?fileId=f4&aineistoId=v1',
          '${rippi}', 'v1', 'Rippikirja', 15, 'f4', 'hand');
    `
    );
    before.close();
    const migrated = openDb(path);
    expect(
      migrated
        .query('SELECT id, book_page, date FROM entries ORDER BY id')
        .all()
    ).toEqual([
      { id: 1, book_page: null, date: '3 MAR 1850' },
      { id: 2, book_page: 47, date: null },
      { id: 3, book_page: null, date: '3 MAR 1850' }
    ]);
    expect(
      migrated.query('SELECT page FROM citations WHERE id = 4').get()
    ).toEqual({ page: rippi });
    migrated.close();
  });
});

describe('schema 18', () => {
  test("turns a Mark's Changes into Conversions, and leaves the rest", () => {
    const before = oldest();
    fill(before);
    before.run(
      `INSERT INTO changes (at, what) VALUES ('2026-11-30',
        '{"kind":"mark","at":"entry","volume":"Rippikirja","image":13}')`
    );
    before.close();
    const migrated = openDb(path);
    const kinds = migrated
      .query<{ kind: string; image: number | null }, []>(
        `SELECT json_extract(what, '$.kind') AS kind,
           json_extract(what, '$.image') AS image
         FROM changes ORDER BY id`
      )
      .all();
    expect(kinds).toEqual([
      { kind: 'cited', image: null },
      { kind: 'convert', image: 13 }
    ]);
    migrated.close();
  });
});

describe('schema 19', () => {
  test('gives each Photo no Origin, and a deleted source clears an Origin', () => {
    const before = oldest();
    fill(before);
    before.run(
      "INSERT INTO media (id, file_path, format) VALUES (7, 'a.jpg', 'image/jpeg')"
    );
    before.close();
    const migrated = openDb(path);
    expect(
      migrated.query('SELECT source_id FROM media WHERE id = 7').get()
    ).toEqual({ source_id: null });
    migrated.run("INSERT INTO sources (id, xref) VALUES (9, '@S9@')");
    migrated.run('UPDATE media SET source_id = 9 WHERE id = 7');
    migrated.run('DELETE FROM sources WHERE id = 9');
    expect(
      migrated.query('SELECT source_id FROM media WHERE id = 7').get()
    ).toEqual({ source_id: null });
    migrated.close();
  });
});

describe('schema 20', () => {
  test('deletes an empty Fact of an unknown kind of couple, and keeps the rest', () => {
    const before = oldest();
    fill(before);
    before.run(`
      INSERT INTO families (id, xref) VALUES (5, '@F5@');
      INSERT INTO facts (id, scope_type, scope_id, tag, type, date_text) VALUES
        (10, 'family', 5, 'EVEN', 'MYHERITAGE:REL_UNKNOWN', NULL),
        (11, 'family', 5, 'EVEN', 'MYHERITAGE:REL_UNKNOWN', '1900'),
        (12, 'family', 5, 'EVEN', 'MYHERITAGE:REL_UNKNOWN', NULL),
        (13, 'family', 5, 'EVEN', 'MYHERITAGE:REL_PARTNERS', NULL);
      INSERT INTO notes (owner_type, owner_id, text) VALUES ('fact', 12, 'Kirje');
    `);
    before.close();
    const migrated = openDb(path);
    const ids = migrated
      .query<{ id: number }, []>(
        "SELECT id FROM facts WHERE scope_type = 'family' ORDER BY id"
      )
      .all()
      .map((r) => r.id);
    expect(ids).toEqual([11, 12, 13]);
    migrated.close();
  });
});

describe('schema 21', () => {
  test('moves the title and the notes of the links to their Photo', () => {
    const before = oldest();
    fill(before);
    before.run(`
      INSERT INTO media (id, file_path, format) VALUES
        (7, 'a.jpg', 'image/jpeg'), (8, 'b.jpg', 'image/jpeg');
      INSERT INTO media_links (id, media_id, scope_type, scope_id, title) VALUES
        (20, 7, 'person', 1, NULL), (21, 7, 'person', 2, 'Sauna'),
        (22, 7, 'family', 1, 'Toinen'), (23, 8, 'person', 1, ' ');
      INSERT INTO shared_notes (id, xref, text) VALUES (3, '@N3@', 'Jaettu');
      INSERT INTO notes (id, owner_type, owner_id, text, shared_note_id,
        sort_order) VALUES
        (30, 'media_link', 22, 'Kesä', NULL, 0),
        (31, 'media_link', 21, NULL, 3, 0),
        (33, 'media_link', 20, 'Kesä', NULL, 0),
        (32, 'person', 1, 'Muistiin', NULL, 0);
      INSERT INTO citations (scope_type, scope_id, source_id)
        VALUES ('note', 30, 1);
    `);
    before.close();
    const migrated = openDb(path);
    expect(
      migrated
        .query(
          'SELECT id, title, description FROM media WHERE id > 1 ORDER BY id'
        )
        .all()
    ).toEqual([
      // The same text on two links shows one time, at its first place.
      { id: 7, title: 'Sauna', description: 'Kesä\n\nJaettu' },
      { id: 8, title: null, description: null }
    ]);
    expect(
      migrated.query('SELECT id, owner_type FROM notes ORDER BY id').all()
    ).toEqual([{ id: 32, owner_type: 'person' }]);
    expect(
      migrated
        .query("SELECT COUNT(*) AS n FROM citations WHERE scope_type = 'note'")
        .get()
    ).toEqual({ n: 0 });
    expect(() =>
      migrated.run(
        "INSERT INTO notes (owner_type, owner_id, text) VALUES ('media_link', 20, 'x')"
      )
    ).toThrow(/CHECK/u);
    migrated.close();
  });
});

describe('schema 22', () => {
  test('keeps each Reminder on what it was on, and on no Photo', () => {
    const before = oldest();
    fill(before);
    before.close();
    const migrated = openDb(path);
    expect(
      migrated.query('SELECT text, person_id, media_id FROM reminders').all()
    ).toEqual([{ text: 'Etsi kuolinpäivä', person_id: 1, media_id: null }]);
    migrated.close();
  });
});

describe('opening a database', () => {
  test('older than the oldest schema migrated, it has to be imported again', () => {
    oldest(OLDEST_MIGRATED - 1).close();
    expect(() => openDb(path)).toThrow(OutdatedDatasetError);
  });

  test('a newer app built, it is left alone', () => {
    oldest(SCHEMA_VERSION + 1).close();
    expect(() => openDb(path)).toThrow(/newer version/u);
  });
});

describe('migrate', () => {
  const steps: Migration[] = [
    {
      to: OLDEST_MIGRATED + 1,
      up: (db) => {
        db.run('ALTER TABLE reminders ADD COLUMN due TEXT');
      }
    },
    {
      to: OLDEST_MIGRATED + 2,
      up: (db) => {
        db.run("UPDATE reminders SET due = 'soon'");
      }
    }
  ];
  function backup() {
    return join(dir, 'db.before-migration.sqlite');
  }

  test('runs the steps after its version, and keeps a copy from before', () => {
    const db = oldest(OLDEST_MIGRATED + 1);
    db.run('ALTER TABLE reminders ADD COLUMN due TEXT');
    fill(db);
    migrate(db, steps, backup());
    expect(versionOf(db)).toBe(OLDEST_MIGRATED + 2);
    expect(db.query('SELECT due FROM reminders').all()).toEqual([
      { due: 'soon' }
    ]);
    db.close();
    const copy = new Database(backup(), { readonly: true });
    expect(versionOf(copy)).toBe(OLDEST_MIGRATED + 1);
    expect(copy.query('SELECT due FROM reminders').all()).toEqual([
      { due: null }
    ]);
    copy.close();
  });

  test('does nothing to a database already migrated', () => {
    const db = oldest(OLDEST_MIGRATED + 2);
    migrate(db, steps, backup());
    expect(versionOf(db)).toBe(OLDEST_MIGRATED + 2);
    expect(existsSync(backup())).toBe(false);
    db.close();
  });

  test('a step that fails leaves the database as it was', () => {
    const db = oldest();
    fill(db);
    const failing: Migration[] = [
      ...steps,
      {
        to: OLDEST_MIGRATED + 3,
        up: () => {
          throw new Error('broken step');
        }
      }
    ];
    expect(() => {
      migrate(db, failing, null);
    }).toThrow('broken step');
    expect(versionOf(db)).toBe(OLDEST_MIGRATED);
    const columns = db
      .query<{ name: string }, []>('PRAGMA table_info(reminders)')
      .all()
      .map((c) => c.name);
    expect(columns).not.toContain('due');
    db.close();
  });

  test('a step that breaks a foreign key is undone', () => {
    const db = oldest();
    fill(db);
    const breaking: Migration[] = [
      {
        to: OLDEST_MIGRATED + 1,
        up: (d) => {
          d.run('DELETE FROM persons WHERE id = 1');
        }
      }
    ];
    expect(() => {
      migrate(db, breaking, null);
    }).toThrow(/foreign keys/u);
    expect(db.query('SELECT COUNT(*) AS n FROM persons').get()).toEqual({
      n: 2
    });
    expect(db.query('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 });
    db.close();
  });
});

describe('a step', () => {
  const ALLOWED = new Set(['bun:sqlite', './migrations']);

  // A step that used the code of the app would change with it. It could also
  // fail on a database that is older than that code expects.
  test("is frozen: it imports none of the app's code", () => {
    const steps = readdirSync(import.meta.dir).filter((f) =>
      /^migration-\d+\.ts$/u.test(f)
    );
    for (const step of steps) {
      const source = readFileSync(join(import.meta.dir, step), 'utf8');
      const outside = [...source.matchAll(/from '(?<from>[^']+)'/gu)]
        .map((m) => m.groups!.from!)
        .filter((from) => !ALLOWED.has(from));
      expect({ step, outside }).toEqual({ step, outside: [] });
    }
  });
});
