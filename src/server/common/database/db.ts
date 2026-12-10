import { Database } from 'bun:sqlite';

import {
  latestOf,
  migrate,
  MIGRATIONS,
  OLDEST_MIGRATED,
  versionOf
} from './migrations';

const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS persons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    xref TEXT UNIQUE NOT NULL,
    uid TEXT,
    sex TEXT,
    change_date TEXT,
    change_time TEXT
  );

  CREATE TABLE IF NOT EXISTS names (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    person_id INTEGER NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
    full_text TEXT NOT NULL,
    given TEXT,
    surname TEXT,
    suffix TEXT,
    name_type TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS names_person_idx ON names(person_id);
  CREATE TABLE IF NOT EXISTS name_pieces (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name_id INTEGER NOT NULL REFERENCES names(id) ON DELETE CASCADE,
    tag TEXT NOT NULL,
    value TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS name_pieces_name_idx ON name_pieces(name_id);
  CREATE INDEX IF NOT EXISTS names_surname_idx ON names(surname);

  CREATE TABLE IF NOT EXISTS families (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    xref TEXT UNIQUE NOT NULL,
    uid TEXT,
    husband_id INTEGER REFERENCES persons(id) ON DELETE SET NULL,
    wife_id INTEGER REFERENCES persons(id) ON DELETE SET NULL,
    change_date TEXT,
    change_time TEXT
  );

  CREATE TABLE IF NOT EXISTS family_children (
    family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    person_id INTEGER NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (family_id, person_id)
  );
  CREATE INDEX IF NOT EXISTS family_children_person_idx ON family_children(person_id);

  CREATE TABLE IF NOT EXISTS facts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scope_type TEXT NOT NULL CHECK (scope_type IN ('person','family')),
    scope_id INTEGER NOT NULL,
    tag TEXT NOT NULL,
    type TEXT,
    date_text TEXT,
    place TEXT,
    latitude TEXT,
    longitude TEXT,
    address TEXT,
    age TEXT,
    cause TEXT,
    agency TEXT,
    value TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS facts_scope_idx ON facts(scope_type, scope_id);
  CREATE INDEX IF NOT EXISTS facts_tag_idx ON facts(tag);
  CREATE TABLE IF NOT EXISTS addresses (
    owner_type TEXT NOT NULL
      CHECK (owner_type IN ('fact','repository','submitter')),
    owner_id INTEGER NOT NULL,
    text TEXT,
    line1 TEXT,
    line2 TEXT,
    line3 TEXT,
    city TEXT,
    state TEXT,
    postal_code TEXT,
    country TEXT,
    PRIMARY KEY (owner_type, owner_id)
  );
  CREATE TABLE IF NOT EXISTS associations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    person_id INTEGER NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
    associate_id INTEGER NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
    relation TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS media (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    file_path TEXT UNIQUE NOT NULL,
    format TEXT,
    original_path TEXT,
    -- The Origin of a Photo: the source that it came from (ADR-0044).
    source_id INTEGER REFERENCES sources(id) ON DELETE SET NULL,
    -- The title and the description of a Photo, as its OBJE record gives them.
    title TEXT,
    description TEXT,
    -- The date and the place of a Photo, as the _DATE and the _PLAC of its
    -- OBJE record give them (ADR-0047). The date has the GEDCOM form.
    date_text TEXT,
    place TEXT,
    -- The place of the Photo on the Timeline: 0 is the first (ADR-0047).
    timeline INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS media_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    media_id INTEGER NOT NULL REFERENCES media(id) ON DELETE CASCADE,
    scope_type TEXT NOT NULL
      CHECK (scope_type IN ('person','family','fact','citation')),
    scope_id INTEGER NOT NULL,
    object_order INTEGER NOT NULL DEFAULT 0,
    crop_top INTEGER,
    crop_left INTEGER,
    crop_width INTEGER,
    crop_height INTEGER,
    -- A person's link with a Box is their Tag in the Photo (ADR-0020).
    sort_order INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS media_links_scope_idx ON media_links(scope_type, scope_id);
  -- A person is tagged once in a Photo.
  CREATE UNIQUE INDEX IF NOT EXISTS media_links_tag_idx
    ON media_links(media_id, scope_id)
    WHERE scope_type = 'person' AND crop_top IS NOT NULL;

  CREATE TABLE IF NOT EXISTS repositories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    xref TEXT UNIQUE NOT NULL,
    name TEXT,
    phone TEXT,
    change_date TEXT,
    change_time TEXT
  );
  CREATE TABLE IF NOT EXISTS sources (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    xref TEXT UNIQUE NOT NULL,
    title TEXT,
    author TEXT,
    publisher TEXT,
    text TEXT,
    data_events TEXT,
    change_date TEXT,
    change_time TEXT
  );
  CREATE TABLE IF NOT EXISTS source_repositories (
    source_id INTEGER NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
    repository_id INTEGER NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  -- An Entry in a church book, on an Image with its Box, held once for
  -- the app's Citations that cite it (ADR-0026).
  CREATE TABLE IF NOT EXISTS entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_id INTEGER REFERENCES sources(id) ON DELETE SET NULL,
    page TEXT,
    event TEXT,
    text TEXT,
    volume_id TEXT NOT NULL,
    volume TEXT NOT NULL,
    image INTEGER NOT NULL,
    file_id TEXT NOT NULL,
    box_left INTEGER NOT NULL,
    box_top INTEGER NOT NULL,
    box_width INTEGER NOT NULL,
    box_height INTEGER NOT NULL,
    -- What the Entry says as its book writes it (ADR-0033): the date of
    -- its Event, and of the birth or death it follows (a baptism's Born,
    -- a burial's Died), as GEDCOM dates, and its place as it writes it.
    date TEXT,
    life_date TEXT,
    place TEXT,
    -- The page number the book writes on it, where a converted reference
    -- gave it (ADR-0039).
    book_page INTEGER
  );

  CREATE TABLE IF NOT EXISTS citations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scope_type TEXT NOT NULL CHECK (
      scope_type IN ('person','family','name','note','shared_note')
    ),
    scope_id INTEGER NOT NULL,
    source_id INTEGER REFERENCES sources(id) ON DELETE SET NULL,
    page TEXT,
    event TEXT,
    role TEXT,
    quality INTEGER,
    data_date TEXT,
    text TEXT,
    -- The Astia Image or Volume a Conversion or Match links, with the
    -- entry's Box in pixels of the full-size Image.
    link_volume_id TEXT,
    link_volume TEXT,
    link_image INTEGER,
    link_file_id TEXT,
    link_box_left INTEGER,
    link_box_top INTEGER,
    link_box_width INTEGER,
    link_box_height INTEGER,
    link_by TEXT CHECK (link_by IN ('hand','vision')),
    sort_order INTEGER NOT NULL DEFAULT 0,
    -- The Entry a Citation of an Entry cites, which holds its source,
    -- page, Event, text and link (ADR-0026), left empty here.
    entry_id INTEGER REFERENCES entries(id),
    CHECK ((link_volume_id IS NULL) = (link_by IS NULL))
  );
  CREATE INDEX IF NOT EXISTS citations_scope_idx ON citations(scope_type, scope_id);
  CREATE INDEX IF NOT EXISTS citations_entry_idx ON citations(entry_id);
  -- The Facts a Citation supports: its person's, their marriages', or a
  -- family Citation's family's (ADR-0022). Nothing is written on a Fact.
  CREATE TABLE IF NOT EXISTS fact_citations (
    fact_id INTEGER NOT NULL REFERENCES facts(id) ON DELETE CASCADE,
    citation_id INTEGER NOT NULL REFERENCES citations(id) ON DELETE CASCADE,
    PRIMARY KEY (fact_id, citation_id)
  );
  CREATE INDEX IF NOT EXISTS fact_citations_citation_idx ON fact_citations(citation_id);
  -- The Book list: the Volumes added to the dataset's list of church
  -- books beside those its Citations link into, with the parish archive
  -- each is in. No export writes it.
  CREATE TABLE IF NOT EXISTS listed_books (
    volume_id TEXT PRIMARY KEY,
    archive_id TEXT NOT NULL
  );
  -- Reminders, on a person, an Image (maybe about a person too), a
  -- Photo or nothing. A Reminder on a Photo has no person and no Image.
  -- No export writes them.
  CREATE TABLE IF NOT EXISTS reminders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    text TEXT NOT NULL,
    person_id INTEGER REFERENCES persons(id) ON DELETE CASCADE,
    volume_id TEXT,
    volume TEXT,
    image INTEGER,
    file_id TEXT,
    created_at TEXT NOT NULL,
    done_at TEXT,
    media_id INTEGER REFERENCES media(id) ON DELETE CASCADE,
    CHECK ((volume_id IS NULL) = (volume IS NULL)),
    CHECK ((volume_id IS NULL) = (image IS NULL)),
    CHECK ((volume_id IS NULL) = (file_id IS NULL))
  );

  -- The Changes: what was done in the app, oldest first. Its what is a
  -- ChangeWhat as JSON. What it was on is held as a Reminder's is, with
  -- who naming the person as they were then. The media_id of a Change on a
  -- Photo is its Photo. A person or Citation gone leaves it on its Photo, on
  -- nothing, or on the Citation's person. A Photo gone leaves it on its person
  -- or on nothing. No export writes them.
  CREATE TABLE IF NOT EXISTS changes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    what TEXT NOT NULL,
    who TEXT,
    person_id INTEGER REFERENCES persons(id) ON DELETE SET NULL,
    citation_id INTEGER REFERENCES citations(id) ON DELETE SET NULL,
    volume_id TEXT,
    volume TEXT,
    image INTEGER,
    file_id TEXT,
    media_id INTEGER REFERENCES media(id) ON DELETE SET NULL,
    via TEXT CHECK (via IN ('assistant'))
  );

  CREATE TABLE IF NOT EXISTS shared_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    xref TEXT UNIQUE NOT NULL,
    text TEXT NOT NULL,
    change_date TEXT,
    change_time TEXT
  );
  CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_type TEXT NOT NULL CHECK (owner_type IN (
      'person','family','fact','place','name','source','citation',
      'association'
    )),
    owner_id INTEGER NOT NULL,
    -- Written out, or a pointer to a shared note.
    text TEXT,
    shared_note_id INTEGER REFERENCES shared_notes(id) ON DELETE CASCADE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    CHECK ((text IS NULL) <> (shared_note_id IS NULL))
  );
  CREATE INDEX IF NOT EXISTS notes_owner_idx ON notes(owner_type, owner_id);
  CREATE TABLE IF NOT EXISTS submitters (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    xref TEXT UNIQUE NOT NULL,
    name TEXT,
    phone TEXT,
    email TEXT,
    website TEXT,
    change_date TEXT,
    change_time TEXT
  );
  CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`;

// The schema of a new database. Each change to it is also a step in MIGRATIONS.
// That step takes an older database to the same tables (ADR-0018). A column
// that a step adds goes last in its table here, because ALTER TABLE puts it
// there.
export const SCHEMA_VERSION = latestOf(MIGRATIONS);

export class OutdatedDatasetError extends Error {
  constructor(
    message: string,
    readonly by: 'older' | 'newer'
  ) {
    super(message);
  }
}

function hasTables(db: Database) {
  return (
    db
      .query<{ n: number }, []>(
        "SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table'"
      )
      .get()!.n > 0
  );
}

// The result is null for a database in memory.
function backupOf(path: string) {
  if (path === ':memory:' || path === '') return null;
  return `${path.replace(/\.sqlite$/u, '')}.before-migration.sqlite`;
}

// It makes the schema in a new database and migrates an older one. It throws
// OutdatedDatasetError for a database that is older than the oldest migrated
// schema, or that a newer app built.
export function openDb(path: string): Database {
  const db = new Database(path, { create: true });
  db.run('PRAGMA foreign_keys = ON;');
  // Two processes can write at the same time, for example the dev server and
  // the app.
  db.run('PRAGMA busy_timeout = 5000;');
  if (hasTables(db)) {
    const version = versionOf(db);
    if (version < OLDEST_MIGRATED) {
      db.close();
      throw new OutdatedDatasetError(
        `made by an older version of the app, from before schema ${OLDEST_MIGRATED}`,
        'older'
      );
    }
    if (version > SCHEMA_VERSION) {
      db.close();
      throw new OutdatedDatasetError(
        `made by a newer version of the app (schema ${version}, now ${SCHEMA_VERSION})`,
        'newer'
      );
    }
    if (version < SCHEMA_VERSION) {
      try {
        migrate(db, MIGRATIONS, backupOf(path));
      } catch (err) {
        db.close();
        throw err;
      }
    }
    return db;
  }
  // One transaction writes the whole schema to the disk once. Without it, each
  // statement waits for its own write, and a new database takes about 50 ms.
  db.transaction(() => {
    for (const stmt of SCHEMA_SQL.split(';')
      .map((s) => s.trim())
      .filter((s) => s !== '')) {
      db.run(stmt);
    }
    db.run(`PRAGMA user_version = ${SCHEMA_VERSION};`);
  })();
  return db;
}

// An import uses it to read the data that it keeps from the dataset that it
// replaces.
export function openAnyDb(path: string): Database {
  return new Database(path, { readonly: true });
}
