// Only this module reads and writes the meta of a dataset.

import type { Database } from 'bun:sqlite';
import { constants, existsSync, renameSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readdir, rename, rm } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';

import {
  openAnyDb,
  openDb,
  OutdatedDatasetError
} from '@/server/common/database/db';
import { saveExport } from '@/server/export/dataset';
import { buildImport } from '@/server/import/dataset';
import type { ImportRequest } from '@/server/import/dataset';
import { createRecords } from '@/server/persons/records';
import type { DatasetInfo, PersonName } from '@/shared/types';

import { packPeople } from './copy';

const SLUG_RE = /^[a-z0-9][a-z0-9_-]*$/u;

function validateSlug(slug: string): void {
  if (!SLUG_RE.test(slug)) {
    throw new Error(`invalid dataset slug: ${JSON.stringify(slug)}`);
  }
}

export class DatasetNotFound extends Error {
  constructor(slug: string) {
    super(`dataset not found: ${slug}`);
  }
}

export class DatasetExists extends Error {
  readonly taken: string;

  constructor(name: string) {
    super(
      `There's a dataset named ${name} already. Import this under another name.`
    );
    this.taken = name;
  }
}

interface StagingDataset {
  db: Database;
  mediaDir: string;
  // Puts the staged dataset in place under its slug in one atomic step. It
  // closes the staged handle, and the next open() opens the new dataset.
  commit: () => Promise<void>;
  discard: () => Promise<void>;
}

export class DatasetRegistry {
  readonly root: string;
  private readonly cache = new Map<string, Database>();

  constructor(root: string) {
    this.root = resolve(root);
  }

  has(slug: string) {
    validateSlug(slug);
    return existsSync(this.datasetDir(slug));
  }

  mediaDir(slug: string): string {
    validateSlug(slug);
    return join(this.datasetDir(slug), 'media');
  }

  // The result is false when no dataset with that slug existed.
  async delete(slug: string): Promise<boolean> {
    validateSlug(slug);
    const dir = this.datasetDir(slug);
    this.forget(slug);
    if (!existsSync(dir)) return false;
    await rm(dir, { recursive: true, force: true });
    return true;
  }

  // Removes the staging folders of an import that stopped before its commit or
  // discard. A crash or a dev hot reload during an import can cause this. Call
  // it at startup, when no import runs. The staging folders start with a dot,
  // so this never touches a real dataset folder.
  async sweepStaging(): Promise<void> {
    if (!existsSync(this.root)) return;
    const entries = await readdir(this.root, { withFileTypes: true });
    await Promise.all(
      entries
        .filter((e) => e.isDirectory() && e.name.startsWith('.staging-'))
        .map(async (e) => {
          await rm(join(this.root, e.name), { recursive: true, force: true });
        })
    );
  }

  // Imports a GEDCOM or GEDZIP as a new dataset under its slug. It never
  // replaces an existing dataset, because a person edits its tree in the app
  // (ADR-0021). The import builds in a separate folder, so readers see the
  // whole import or nothing.
  async import(req: ImportRequest) {
    if (this.has(req.slug)) {
      throw new DatasetExists(req.displayName ?? req.slug);
    }
    const staging = await this.createStaging(req.slug);
    try {
      // Its scratch folders are also staging folders. So the sweep also removes
      // the folders of a stopped import.
      const built = await buildImport(
        {
          ...staging,
          scratchDir: async () => await mkdtemp(join(this.root, '.staging-'))
        },
        req
      );
      writeMeta(staging.db, {
        display_name: req.displayName ?? req.slug,
        source_filename: req.sourceFilename,
        imported_at: new Date().toISOString(),
        gedcom_version: built.gedcomVersion
      });
      req.log?.('Finishing…');
      await staging.commit();
      const info = this.readAny(req.slug, (db) =>
        readInfo(db!, req.slug, null)
      );
      return { ...built, info };
    } catch (err) {
      await staging.discard();
      throw err;
    }
  }

  // Starts a new dataset under its slug with its first person. This is the only
  // person with no place in the tree, because there is no tree yet. The chart
  // starts from this person. The result is the id of the person and the listed
  // dataset.
  async create(req: { slug: string; displayName: string; first: PersonName }) {
    if (this.has(req.slug)) throw new DatasetExists(req.displayName);
    const staging = await this.createStaging(req.slug);
    try {
      const { given, surname, sex } = req.first;
      const personId = createRecords(staging.db).person(
        { given: given.trim(), surname: surname.trim() },
        sex
      );
      writeMeta(staging.db, { display_name: req.displayName });
      await staging.commit();
      const info = this.readAny(req.slug, (db) =>
        readInfo(db!, req.slug, null)
      );
      return { personId, info };
    } catch (err) {
      await staging.discard();
      throw err;
    }
  }

  // It imports a GEDZIP of these people as any import (copy.ts). The old
  // dataset does not change. The caller checks that the copy is possible.
  async copy(req: {
    from: string;
    personIds: readonly number[];
    slug: string;
    displayName: string;
  }) {
    if (this.has(req.slug)) throw new DatasetExists(req.displayName);
    const gedzip = await packPeople(
      this.open(req.from),
      this.mediaDir(req.from),
      req.personIds,
      await mkdtemp(join(this.root, '.staging-'))
    );
    const { info } = await this.import({
      slug: req.slug,
      displayName: req.displayName,
      source: { gedzip },
      sourceFilename: `${req.from}.gdz`
    });
    try {
      this.copyBookList(req.from, req.slug);
    } catch (err) {
      // Removes the half-made dataset, so its name is free.
      await this.delete(req.slug);
      throw err;
    }
    return info;
  }

  // Copies the whole dataset under a new slug and name. The copy keeps every
  // record with its id and UID, and also its Changes, Reminders and photos. So
  // the two datasets can sync later. The media copy is a clone where the disk
  // can clone, so it uses no space until a file changes.
  async duplicate(from: string, to: { slug: string; displayName: string }) {
    const db = this.open(from);
    if (this.has(to.slug)) throw new DatasetExists(to.displayName);
    await mkdir(this.root, { recursive: true });
    const stagingDir = await mkdtemp(join(this.root, '.staging-'));
    try {
      const path = join(stagingDir, 'db.sqlite');
      db.prepare('VACUUM INTO ?').run(path);
      const media = join(stagingDir, 'media');
      if (existsSync(this.mediaDir(from))) {
        await cp(this.mediaDir(from), media, {
          recursive: true,
          mode: constants.COPYFILE_FICLONE
        });
      } else await mkdir(media);
      const copy = openDb(path);
      try {
        setDisplayName(copy, to.displayName);
      } finally {
        copy.close();
      }
      await rename(stagingDir, this.datasetDir(to.slug));
    } catch (err) {
      await rm(stagingDir, { recursive: true, force: true });
      throw err;
    }
    return this.info(to.slug)!;
  }

  // Gives the dataset a new name. The folder moves when the slug of the name
  // changes, so the old name is free for another dataset. Like a delete, the
  // move closes the Database, so work that still uses it fails.
  rename(slug: string, to: { slug: string; displayName: string }) {
    if (to.slug !== slug && this.has(to.slug)) {
      throw new DatasetExists(to.displayName);
    }
    setDisplayName(this.open(slug), to.displayName);
    if (to.slug !== slug) {
      // The move is synchronous, so no open() of the old slug comes between
      // the close and the move.
      this.forget(slug);
      renameSync(this.datasetDir(slug), this.datasetDir(to.slug));
    }
    return this.info(to.slug)!;
  }

  // No GEDZIP carries them.
  private copyBookList(from: string, to: string) {
    const rows = this.open(from)
      .query<{ volume_id: string; archive_id: string }, []>(
        'SELECT volume_id, archive_id FROM listed_books'
      )
      .all();
    const add = this.open(to).prepare(
      'INSERT OR IGNORE INTO listed_books (volume_id, archive_id) VALUES (?, ?)'
    );
    for (const r of rows) add.run(r.volume_id, r.archive_id);
  }

  async export(slug: string, options: { dir?: string } = {}) {
    return await saveExport(
      { slug, db: this.open(slug), mediaDir: this.mediaDir(slug) },
      options
    );
  }

  // The dot prefix keeps it out of list(). The commit puts it in place.
  async createStaging(slug: string): Promise<StagingDataset> {
    validateSlug(slug);
    const finalDir = this.datasetDir(slug);
    await mkdir(this.root, { recursive: true });
    const stagingDir = await mkdtemp(join(this.root, '.staging-'));
    const mediaDir = join(stagingDir, 'media');
    await mkdir(mediaDir, { recursive: true });
    const db = openDb(join(stagingDir, 'db.sqlite'));

    let settled = false;
    function closeOnce(): void {
      if (settled) return;
      settled = true;
      db.close();
    }
    return {
      db,
      mediaDir,
      commit: async () => {
        closeOnce();
        this.forget(slug);
        await rm(finalDir, { recursive: true, force: true });
        await rename(stagingDir, finalDir);
      },
      discard: async () => {
        closeOnce();
        await rm(stagingDir, { recursive: true, force: true });
      }
    };
  }

  async list(): Promise<DatasetInfo[]> {
    if (!existsSync(this.root)) return [];
    const entries = await readdir(this.root, { withFileTypes: true });
    const out: DatasetInfo[] = [];
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      if (!SLUG_RE.test(e.name)) continue;
      const info = this.info(e.name);
      if (info !== null) out.push(info);
    }
    out.sort((a, b) => a.slug.localeCompare(b.slug));
    return out;
  }

  // The result is null when no dataset can be read.
  info(slug: string) {
    validateSlug(slug);
    const by = this.outdatedBy(slug);
    if (by === null) {
      try {
        return readInfo(this.open(slug), slug, null);
      } catch {
        return null;
      }
    }
    return this.readAny(slug, (db) => {
      if (db === null) return null;
      try {
        return readInfo(db, slug, by);
      } catch {
        return null;
      }
    });
  }

  // The result is null when it opens, or fails for another reason.
  private outdatedBy(slug: string) {
    try {
      this.open(slug);
      return null;
    } catch (err) {
      return err instanceof OutdatedDatasetError ? err.by : null;
    }
  }

  // It throws DatasetNotFound, or OutdatedDatasetError for a database from an
  // older version.
  open(slug: string): Database {
    validateSlug(slug);
    const cached = this.cache.get(slug);
    if (cached !== undefined) return cached;
    const dbPath = join(this.datasetDir(slug), 'db.sqlite');
    if (!existsSync(dbPath)) throw new DatasetNotFound(slug);
    const db = openDb(dbPath);
    this.cache.set(slug, db);
    return db;
  }

  private forget(slug: string) {
    this.cache.get(slug)?.close();
    this.cache.delete(slug);
  }

  // Reads the database of the dataset, read-only and from any version. `read`
  // gets null when there is no database or it cannot open.
  private readAny<T>(slug: string, read: (db: Database | null) => T) {
    const dbPath = join(this.datasetDir(slug), 'db.sqlite');
    let db: Database | null = null;
    try {
      if (existsSync(dbPath)) db = openAnyDb(dbPath);
    } catch {
      db = null;
    }
    try {
      return read(db);
    } finally {
      db?.close();
    }
  }

  private datasetDir(slug: string): string {
    return join(this.root, slug);
  }
}

export function mediaDirOf(db: Database): string {
  return join(dirname(db.filename), 'media');
}

export function slugOf(db: Database): string {
  return basename(dirname(db.filename));
}

// The function does not write a null value.
function writeMeta(db: Database, meta: Record<string, string | null>) {
  const write = db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)');
  for (const [key, value] of Object.entries(meta)) {
    if (value !== null) write.run(key, value);
  }
}

function setDisplayName(db: Database, name: string) {
  db.run(
    "INSERT INTO meta (key, value) VALUES ('display_name', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
    [name]
  );
}

function readInfo(
  db: Database,
  slug: string,
  outdated: DatasetInfo['outdated']
) {
  const meta = new Map<string, string>(
    db
      .query<{ key: string; value: string }, []>('SELECT key, value FROM meta')
      .all()
      .map((r) => [r.key, r.value])
  );
  function count(table: string) {
    return (
      db
        .query<{ n: number }, []>(`SELECT COUNT(*) AS n FROM ${table}`)
        .get() ?? { n: 0 }
    ).n;
  }
  return {
    slug,
    displayName: meta.get('display_name') ?? slug,
    personCount: count('persons'),
    familyCount: count('families'),
    importedAt: meta.get('imported_at') ?? null,
    sourceFilename: meta.get('source_filename') ?? null,
    outdated
  };
}
