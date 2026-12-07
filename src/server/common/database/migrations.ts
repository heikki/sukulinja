// When the database of a dataset opens, the migration takes it to the schema of
// the app, one step at a time (ADR-0018). Each step takes it from the version
// before to `to`. It keeps all data that the app made: Citations, Tags,
// Reminders and Changes.
//
// A step runs with foreign keys off, so it can rebuild a table as the ALTER
// TABLE page of SQLite describes. It makes `new_<table>` as in the current
// schema, copies the rows, drops the old table and renames the new table. The
// step checks the keys before the commit.
//
// A step is frozen. It does what it did when it was written, whatever the app
// does now. It has its own SQL and helpers. It imports no code of the app
// except this file (migrations.test.ts checks this). So a change to the tables
// or rules of the app cannot change it.

import type { Database } from 'bun:sqlite';
import { copyFileSync } from 'node:fs';

export interface Migration {
  to: number;
  up: (db: Database) => void;
}

// The oldest schema that a migration starts from. An older database must be
// imported again.
export const OLDEST_MIGRATED = 14;

// Schema 15: a Reminder can be on nothing. So the step removes the CHECK for a
// person or an Image.
function remindersOnNothing(db: Database) {
  db.run(`
    CREATE TABLE new_reminders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      text TEXT NOT NULL,
      person_id INTEGER REFERENCES persons(id) ON DELETE CASCADE,
      volume_id TEXT,
      volume TEXT,
      image INTEGER,
      file_id TEXT,
      created_at TEXT NOT NULL,
      done_at TEXT,
      CHECK ((volume_id IS NULL) = (volume IS NULL)),
      CHECK ((volume_id IS NULL) = (image IS NULL)),
      CHECK ((volume_id IS NULL) = (file_id IS NULL))
    )
  `);
  const columns =
    'id, text, person_id, volume_id, volume, image, file_id, created_at, done_at';
  db.run(
    `INSERT INTO new_reminders (${columns}) SELECT ${columns} FROM reminders`
  );
  // Keeps the used ids, so the id of a deleted Reminder does not come again.
  db.run("DELETE FROM sqlite_sequence WHERE name = 'new_reminders'");
  db.run(`
    INSERT INTO sqlite_sequence (name, seq)
    SELECT 'new_reminders', seq FROM sqlite_sequence WHERE name = 'reminders'
  `);
  db.run('DROP TABLE reminders');
  db.run('ALTER TABLE new_reminders RENAME TO reminders');
}

// Schema 16: the data of a record tells if the app made it, not a flag. A
// Citation from the app is a Citation of an Entry (ADR-0026). A media link of a
// person with a Box is their Tag (ADR-0020). So the step removes `added_in_app`
// from both. Nothing else reads it, and there is no new import.
function noAddedInApp(db: Database) {
  db.run('ALTER TABLE citations DROP COLUMN added_in_app');
  db.run(`
    CREATE TABLE new_media_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      media_id INTEGER NOT NULL REFERENCES media(id) ON DELETE CASCADE,
      scope_type TEXT NOT NULL
        CHECK (scope_type IN ('person','family','fact','citation')),
      scope_id INTEGER NOT NULL,
      object_order INTEGER NOT NULL DEFAULT 0,
      title TEXT,
      crop_top INTEGER,
      crop_left INTEGER,
      crop_width INTEGER,
      crop_height INTEGER,
      sort_order INTEGER NOT NULL DEFAULT 0
    )
  `);
  const columns = `id, media_id, scope_type, scope_id, object_order, title,
    crop_top, crop_left, crop_width, crop_height, sort_order`;
  db.run(
    `INSERT INTO new_media_links (${columns})
     SELECT ${columns} FROM media_links`
  );
  db.run("DELETE FROM sqlite_sequence WHERE name = 'new_media_links'");
  db.run(`
    INSERT INTO sqlite_sequence (name, seq)
    SELECT 'new_media_links', seq FROM sqlite_sequence
    WHERE name = 'media_links'
  `);
  db.run('DROP TABLE media_links');
  db.run('ALTER TABLE new_media_links RENAME TO media_links');
  db.run(
    'CREATE INDEX media_links_scope_idx ON media_links(scope_type, scope_id)'
  );
  db.run(`
    CREATE UNIQUE INDEX media_links_tag_idx ON media_links(media_id, scope_id)
    WHERE scope_type = 'person' AND crop_top IS NOT NULL
  `);
}

// The page number in the text of a converted MyHeritage rippikirja reference
// ("Sivu: 12", or "Sivu12" with a double escape), as its parser read it.
function rippiPageOf(text: string) {
  const found = /Sivu:?[ \t]*(?<n>\d+)/u.exec(text);
  return found === null ? null : Number(found.groups!.n);
}

const MONTHS = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
const FINNISH_MONTHS = [
  'tammi',
  'helmi',
  'maalis',
  'huhti',
  'touko',
  'kesä',
  'heinä',
  'elo',
  'syys',
  'loka',
  'marras',
  'joulu'
];

// The date of the event in the text of a converted MyHeritage index reference,
// its baptism or marriage ("Ristiäiset: 29. Marras 1829 - Mikkeli, …"). The
// result is a GEDCOM date: "29 NOV 1829", "NOV 1829" or "1829". A day that the
// month does not have is left out.
function indexDateOf(text: string) {
  const event =
    /(?:Ristiäiset|Kaste|Avioliitto)\s*:\s*(?<date>[^\n]*?)\s+-\s+[^,\n]+/u.exec(
      text
    )?.groups?.date;
  const m =
    event === undefined
      ? undefined
      : /(?:(?<day>\d{1,2})\.\s*)?(?:(?<month>\p{L}+)\s+)?(?<year>1[5-9]\d\d)/u.exec(
          event
        )?.groups;
  if (m === undefined) return null;
  const word = m.month?.toLowerCase();
  const month = FINNISH_MONTHS.findIndex(
    (name) => word?.startsWith(name) === true
  );
  if (month < 0) return m.year!;
  return withDay(m.day, month, m.year!);
}

// "<day> <MON> <year>". The day is left out when the month does not have it.
function withDay(dayText: string | undefined, month: number, year: string) {
  const ym = `${MONTHS[month]} ${year}`;
  if (dayText === undefined) return ym;
  const days = new Date(Date.UTC(Number(year), month + 1, 0)).getUTCDate();
  const day = Number(dayText);
  return day < 1 || day > days ? ym : `${day} ${ym}`;
}

// Schema 17: the Entry keeps the location in the book from a converted
// reference (ADR-0039). The step reads it one time from the text of the
// Conversion. A rippikirja reference gives the page number in the book. An
// index gives the date of its Event, when the Entry has none. After that,
// nothing needs the page that a Conversion moved aside. The page of a reference
// is its own again, and the step removes `original_page`.
function convertedSays(db: Database) {
  db.run('ALTER TABLE entries ADD COLUMN book_page INTEGER');
  const converted = db
    .query<{ entryId: number; page: string; text: string | null }, []>(
      `SELECT c.entry_id AS entryId, c.original_page AS page,
         COALESCE(c.text, e.text) AS text
       FROM citations c JOIN entries e ON e.id = c.entry_id
       WHERE c.original_page LIKE '%/collection-%'
       ORDER BY c.id`
    )
    .all();
  const putPage = db.prepare(
    'UPDATE entries SET book_page = ? WHERE id = ? AND book_page IS NULL'
  );
  const putDate = db.prepare(
    'UPDATE entries SET date = ? WHERE id = ? AND date IS NULL'
  );
  for (const { entryId, page, text } of converted) {
    if (page.includes('/collection-10509/')) {
      const bookPage = rippiPageOf(text ?? '');
      if (bookPage !== null) putPage.run(bookPage, entryId);
    } else {
      const date = indexDateOf(text ?? '');
      if (date !== null) putDate.run(date, entryId);
    }
  }
  db.run(
    `UPDATE citations SET page = original_page
     WHERE entry_id IS NULL AND original_page IS NOT NULL`
  );
  db.run('ALTER TABLE citations DROP COLUMN original_page');
}

// Schema 18: a Mark is now a Conversion, because every Mark is at the entry
// (ADR-0040). The Changes of a Mark now say `convert`.
function marksAreConversions(db: Database) {
  db.run(
    `UPDATE changes SET what = json_set(what, '$.kind', 'convert')
     WHERE json_extract(what, '$.kind') = 'mark'`
  );
}

// Schema 19: a Photo can have an Origin, the source that it came from
// (ADR-0044).
function photoOrigins(db: Database) {
  db.run(
    'ALTER TABLE media ADD COLUMN source_id INTEGER REFERENCES sources(id) ON DELETE SET NULL'
  );
}

// Schema 20: MyHeritage wrote an unknown kind of couple as a family EVEN with
// the TYPE `MYHERITAGE:REL_UNKNOWN`. GEDCOM has no such statement, so the step
// deletes such a Fact. It deletes only a Fact with no other data and with
// nothing that holds it. The import now drops the event too.
function noUnknownRelations(db: Database) {
  db.run(`
    DELETE FROM facts
    WHERE scope_type = 'family' AND tag = 'EVEN'
      AND type = 'MYHERITAGE:REL_UNKNOWN'
      AND COALESCE(date_text, place, latitude, longitude, address, age, cause,
        agency, value) IS NULL
      AND id NOT IN (SELECT fact_id FROM fact_citations)
      AND id NOT IN (SELECT owner_id FROM notes WHERE owner_type = 'fact')
      AND id NOT IN (SELECT owner_id FROM addresses WHERE owner_type = 'fact')
      AND id NOT IN
        (SELECT scope_id FROM media_links WHERE scope_type = 'fact')
  `);
}

export const MIGRATIONS: Migration[] = [
  { to: 15, up: remindersOnNothing },
  { to: 16, up: noAddedInApp },
  { to: 17, up: convertedSays },
  { to: 18, up: marksAreConversions },
  { to: 19, up: photoOrigins },
  { to: 20, up: noUnknownRelations }
];

export function latestOf(steps: Migration[]) {
  return steps.at(-1)?.to ?? OLDEST_MIGRATED;
}

// The schema version, in the header field of SQLite. It is 0 in a database from
// before the versions started at 1.
export function versionOf(db: Database) {
  return db.query<{ user_version: number }, []>('PRAGMA user_version').get()!
    .user_version;
}

// Two processes can open it at the same time. The first process to lock it
// migrates, and the other finds the migration done. With `backup`, the function
// first copies the old database file there. With the write lock and no
// write-ahead log, the file alone is the whole database.
export function migrate(
  db: Database,
  steps: Migration[],
  backup: string | null
) {
  const latest = latestOf(steps);
  db.run('PRAGMA foreign_keys = OFF;');
  db.run('BEGIN IMMEDIATE;');
  try {
    const from = versionOf(db);
    if (from < latest) {
      if (backup !== null) copyFileSync(db.filename, backup);
      for (const step of steps) {
        if (step.to > from) step.up(db);
      }
      const broken = db.query('PRAGMA foreign_key_check').all();
      if (broken.length > 0) {
        throw new Error(
          `migrating from schema ${from} broke ${broken.length} foreign keys`
        );
      }
      db.run(`PRAGMA user_version = ${latest};`);
    }
    db.run('COMMIT;');
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  } finally {
    db.run('PRAGMA foreign_keys = ON;');
  }
}
