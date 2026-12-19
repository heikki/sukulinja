import { Database } from 'bun:sqlite';
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';

import { gedcom7Errors } from '@test/gedcom7/validate';

import {
  OutdatedDatasetError,
  SCHEMA_VERSION
} from '@/server/common/database/db';
import { exportGedcom } from '@/server/export/gedcom';

import { DatasetExists, DatasetNotFound, DatasetRegistry } from './registry';

let root = '';
let registry = new DatasetRegistry('/');

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'dataset-registry-'));
  registry = new DatasetRegistry(root);
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

// A dataset under `slug`, with the data that `fill` writes into it.
async function make(
  slug: string,
  fill: (db: Database) => void = () => undefined
) {
  const staged = await registry.createStaging(slug);
  fill(staged.db);
  await staged.commit();
}

describe('open', () => {
  test('returns the same Database instance on repeat calls', async () => {
    await make('foo');
    const a = registry.open('foo');
    const b = registry.open('foo');
    expect(a).toBe(b);
  });

  test('throws DatasetNotFound for an unknown slug', () => {
    expect(() => registry.open('does-not-exist')).toThrow(DatasetNotFound);
  });

  test('rejects invalid slugs', () => {
    expect(() => registry.open('Foo')).toThrow();
    expect(() => registry.open('../baz')).toThrow();
  });
});

describe('createStaging', () => {
  test('stays out of list() until committed, then publishes', async () => {
    const staged = await registry.createStaging('foo');
    staged.db.prepare("INSERT INTO persons (xref) VALUES ('@I1@')").run();
    expect(await registry.list()).toEqual([]);
    expect(existsSync(join(root, 'foo'))).toBe(false);

    await staged.commit();
    const list = await registry.list();
    expect(list.map((d) => d.slug)).toEqual(['foo']);
    expect(list[0]!.personCount).toBe(1);
  });

  test('discard removes the staged work and publishes nothing', async () => {
    const staged = await registry.createStaging('foo');
    await staged.discard();
    expect(await registry.list()).toEqual([]);
    expect(await readdir(root)).toEqual([]);
  });

  test('commit replaces an existing dataset and refreshes the handle', async () => {
    const first = await registry.createStaging('foo');
    first.db.prepare("INSERT INTO persons (xref) VALUES ('@I1@')").run();
    await first.commit();
    // Puts the old handle in the cache.
    registry.open('foo');

    const second = await registry.createStaging('foo');
    second.db
      .prepare("INSERT INTO persons (xref) VALUES ('@I1@'), ('@I2@')")
      .run();
    await second.commit();

    const count = registry
      .open('foo')
      .query<{ n: number }, []>('SELECT COUNT(*) AS n FROM persons')
      .get();
    expect(count?.n).toBe(2);
  });

  test('rejects invalid slugs before any disk write', async () => {
    const [settled] = await Promise.allSettled([registry.createStaging('Foo')]);
    expect(settled.status).toBe('rejected');
    expect(await readdir(root)).toEqual([]);
  });
});

describe('sweepStaging', () => {
  test('removes leftover .staging- dirs but keeps real datasets', async () => {
    await make('keeper');
    // The leftover of an interrupted import.
    await mkdtemp(join(root, '.staging-'));
    await mkdtemp(join(root, '.staging-'));

    await registry.sweepStaging();

    expect(await readdir(root)).toEqual(['keeper']);
  });

  test('is a no-op when the data root does not exist yet', async () => {
    const fresh = new DatasetRegistry(join(root, 'does-not-exist'));
    await fresh.sweepStaging();
    expect(existsSync(join(root, 'does-not-exist'))).toBe(false);
  });
});

describe('delete', () => {
  test('removes the dataset directory and returns true', async () => {
    await make('foo');
    expect(existsSync(join(root, 'foo'))).toBe(true);
    expect(await registry.delete('foo')).toBe(true);
    expect(existsSync(join(root, 'foo'))).toBe(false);
  });

  test('returns false for an unknown slug', async () => {
    expect(await registry.delete('nope')).toBe(false);
  });

  test('closes the cached handle so the slug can be recreated', async () => {
    await make('foo');
    registry.open('foo');
    await registry.delete('foo');
    await make('foo');
    expect(
      registry
        .open('foo')
        .query("SELECT 1 AS ok FROM sqlite_schema WHERE name='meta'")
        .get()
    ).not.toBeNull();
  });

  test('rejects invalid slugs', async () => {
    const [settled] = await Promise.allSettled([registry.delete('Foo')]);
    expect(settled.status).toBe('rejected');
  });
});

describe('list', () => {
  test('empty data root returns []', async () => {
    expect(await registry.list()).toEqual([]);
  });

  test('lists installed datasets sorted by slug, with meta and counts', async () => {
    await make('alpha', (db) => {
      db.prepare(
        "INSERT INTO meta (key, value) VALUES ('display_name', 'Alpha Tree'), ('imported_at', '2026-01-01T00:00:00Z'), ('source_filename', 'alpha.ged')"
      ).run();
      db.prepare("INSERT INTO persons (xref) VALUES ('@I1@'), ('@I2@')").run();
      db.prepare(
        "INSERT INTO families (xref, husband_id, wife_id) VALUES ('@F1@', NULL, NULL)"
      ).run();
    });

    await make('bravo');

    const list = await registry.list();
    expect(list).toEqual([
      {
        slug: 'alpha',
        displayName: 'Alpha Tree',
        personCount: 2,
        familyCount: 1,
        importedAt: '2026-01-01T00:00:00Z',
        sourceFilename: 'alpha.ged',
        outdated: null
      },
      {
        slug: 'bravo',
        displayName: 'bravo',
        personCount: 0,
        familyCount: 0,
        importedAt: null,
        sourceFilename: null,
        outdated: null
      }
    ]);
  });

  test('skips junk subdirs without a db.sqlite', async () => {
    await make('real');
    // A folder without db.sqlite.
    await mkdtemp(join(root, 'junk-'));
    const list = await registry.list();
    expect(list.map((d) => d.slug)).toEqual(['real']);
  });

  test('skips subdirs with invalid slug names', async () => {
    await make('ok');
    await mkdtemp(join(root, 'Bad-'));
    const list = await registry.list();
    expect(list.map((d) => d.slug)).toEqual(['ok']);
  });
});

describe('mediaDir', () => {
  test('returns an absolute path inside the registry root', () => {
    const p = registry.mediaDir('foo');
    expect(isAbsolute(p)).toBe(true);
    expect(p.startsWith(root)).toBe(true);
    expect(p.endsWith(join('foo', 'media'))).toBe(true);
  });

  test('rejects invalid slugs', () => {
    expect(() => registry.mediaDir('Foo')).toThrow();
  });
});

describe('a dataset an older version built', () => {
  async function writeOldDataset(slug: string, version = 0) {
    await mkdir(join(root, slug), { recursive: true });
    const db = new Database(join(root, slug, 'db.sqlite'), { create: true });
    db.run('CREATE TABLE persons (id INTEGER PRIMARY KEY, xref TEXT)');
    db.run('CREATE TABLE families (id INTEGER PRIMARY KEY, xref TEXT)');
    db.run('CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
    db.run("INSERT INTO meta VALUES ('display_name', 'Old Tree')");
    db.run("INSERT INTO persons (xref) VALUES ('@I1@')");
    db.run(`PRAGMA user_version = ${version}`);
    db.close();
  }

  test("won't open", async () => {
    await writeOldDataset('old');
    expect(() => registry.open('old')).toThrow(OutdatedDatasetError);
  });

  test('is listed as outdated', async () => {
    await writeOldDataset('old');
    expect(await registry.list()).toEqual([
      {
        slug: 'old',
        displayName: 'Old Tree',
        personCount: 1,
        familyCount: 0,
        importedAt: null,
        sourceFilename: null,
        outdated: 'older'
      }
    ]);
  });

  test("one a newer version built is listed as the newer one's", async () => {
    await writeOldDataset('new', SCHEMA_VERSION + 1);
    expect(await registry.list()).toMatchObject([
      { slug: 'new', outdated: 'newer' }
    ]);
  });
});

describe('create', () => {
  test('starts a dataset with its one person, whose export is valid', async () => {
    const { personId, info } = await registry.create({
      slug: 'uusi',
      displayName: 'Uusi suku',
      first: { given: ' Matti ', surname: 'Esimerkki', sex: 'M' }
    });
    expect(info).toMatchObject({
      slug: 'uusi',
      displayName: 'Uusi suku',
      personCount: 1,
      familyCount: 0
    });
    const db = registry.open('uusi');
    expect(
      db
        .query(
          'SELECT p.id, p.sex, n.full_text FROM persons p JOIN names n ON n.person_id = p.id'
        )
        .all()
    ).toEqual([{ id: personId, sex: 'M', full_text: 'Matti /Esimerkki/' }]);
    const { text } = exportGedcom(db);
    expect(gedcom7Errors(text)).toEqual([]);
    await expect(
      registry.create({
        slug: 'uusi',
        displayName: 'Uusi',
        first: { given: 'X', surname: '', sex: 'U' }
      })
    ).rejects.toThrow(DatasetExists);
  });
});

describe('duplicate', () => {
  test('copies the whole dataset with its ids, UIDs and photos', async () => {
    const { personId } = await registry.create({
      slug: 'suku',
      displayName: 'Suku',
      first: { given: 'Matti', surname: 'Esimerkki', sex: 'M' }
    });
    registry
      .open('suku')
      .run('UPDATE persons SET uid = ? WHERE id = ?', ['U-1', personId]);
    await Bun.write(join(registry.mediaDir('suku'), 'kuva.jpg'), 'x');
    const info = await registry.duplicate('suku', {
      slug: 'suku-copy',
      displayName: 'Suku copy'
    });
    expect(info).toMatchObject({
      slug: 'suku-copy',
      displayName: 'Suku copy',
      personCount: 1
    });
    expect(
      registry.open('suku-copy').query('SELECT id, uid FROM persons').all()
    ).toEqual([{ id: personId, uid: 'U-1' }]);
    expect(
      await Bun.file(join(registry.mediaDir('suku-copy'), 'kuva.jpg')).text()
    ).toBe('x');
    // The old dataset keeps its name.
    expect(registry.info('suku')?.displayName).toBe('Suku');
    await expect(
      registry.duplicate('suku', { slug: 'suku', displayName: 'Suku' })
    ).rejects.toThrow(DatasetExists);
    expect((await readdir(root)).sort()).toEqual(['suku', 'suku-copy']);
  });
});

describe('rename', () => {
  test('moves the dataset to the slug of its new name', async () => {
    await registry.create({
      slug: 'suku',
      displayName: 'Suku',
      first: { given: 'Matti', surname: 'Esimerkki', sex: 'M' }
    });
    registry.open('suku');
    const info = registry.rename('suku', {
      slug: 'uusi-suku',
      displayName: 'Uusi suku'
    });
    expect(info).toMatchObject({ slug: 'uusi-suku', displayName: 'Uusi suku' });
    expect(registry.has('suku')).toBe(false);
    expect(
      registry.open('uusi-suku').query('SELECT id FROM persons').all()
    ).toHaveLength(1);
  });

  test('keeps the folder when the slug stays', async () => {
    await make('suku');
    const info = registry.rename('suku', {
      slug: 'suku',
      displayName: 'SUKU'
    });
    expect(info.displayName).toBe('SUKU');
  });

  test('refuses the name of another dataset', async () => {
    await make('suku');
    await make('toinen');
    expect(() =>
      registry.rename('suku', { slug: 'toinen', displayName: 'Toinen' })
    ).toThrow(DatasetExists);
    expect(registry.has('suku')).toBe(true);
  });
});
