# A dataset's database migrates to the new schema as it opens

_ADR-0030 amends this ADR: the `rejections` table is gone (schema 10)._

Until now, each schema change (Reminders, the Changes, Tags) meant a new import of each dataset, in dev and in the installed app. A database built by another schema did not open (ADR-0013). The reason was that the app does not keep the source file, so there is nothing to upgrade from. That is true only for a change that stores a part of the GEDCOM that the import dropped before. Most changes are to what the app itself keeps, and the database already holds all of that. The entries model (`.scratch/citation-practices/entries.md`) is a change of this kind. It moves the Box and the transcription from citations into a separate table.

So now the app takes a database to the schema of the app when it opens it.

- **Migrations are steps in order.** `MIGRATIONS` in `src/server/database/migrations.ts` lists them. Each step takes a database from the version before to its `to`. The latest `to` is `SCHEMA_VERSION`. A schema change is a change to `SCHEMA_SQL`, from which the app builds a new database, and a step that does the same to a current database.
- **They run when the app opens the database**, all in one transaction. The app writes the version at the end. If a step fails, or leaves a foreign key that points at nothing, the full migration is undone. Then the dataset stays as it was.
- **Two processes can open it at the same time.** The app and the vision pass both write to it. The migration takes the write lock first (`BEGIN IMMEDIATE`), and reads the version again under the lock. The first process migrates. The second process finds the migration already done.
- **The app keeps the database as it was next to it**, as `db.before-migration.sqlite`. It copies it while it holds the lock. The rollback of a migration covers a step that fails. The copy covers a step that does the wrong thing without a failure. The next migration replaces the copy. A re-import removes it with the dataset.
- **Foreign keys are off while the steps run.** So a step can build a table again as the `ALTER TABLE` documentation of SQLite describes. It makes the new table, copies the rows, drops the old table and renames the new table into its place. That is how to change a `CHECK`, drop a column or move data into a new table. A new column needs only `ALTER TABLE ADD COLUMN`. The column also goes last in its table in `SCHEMA_SQL`, where `ALTER TABLE` puts it.
- **A step is frozen.** It holds its own SQL and helpers, written for the schema that it starts from. It uses no code of the app, because that code continues to change with the schema. A step that called the code of the import would change with it, or fail on a database one version older than that code expects. A test checks that a step imports only `bun:sqlite` and `migrations.ts`.
- **The app keeps what it made.** A step never drops Citations made in the app, Marks, Tags, Reminders, Rejections or the Changes. It moves them to where the new schema holds them.
- **A new import is optional.** When a schema change stores a part of the GEDCOM that the app did not store before, the step adds its column or table empty. A new import of the dataset fills it, and merges as ADR-0013 says, at any convenient time.
- **Versions start again at 1, in the `user_version` of SQLite.** The old numbering, up to 11 in the `schema_version` of `meta`, is dropped, because nobody wrote steps for it. A database from before has `user_version` 0. So it is out of date and needs a new import, one time. The app also does not open a database that a newer app built, because this app does not know its schema.
- **A test keeps the steps in line with `SCHEMA_SQL`.** `schema-1.sql` is the schema as version 1 built it. The test builds a database from it with a Citation, a Tag, a Reminder and a Change made in the app, and migrates it. The result must have the same tables, columns, keys, indexes and `CHECK`s as a new database, and each row that it had. A step that moves rows on purpose says so in the test. CI runs this on the older SQLite of macOS.

## Considered options

- **Continue with new imports.** Rejected: each change costs an import of each dataset in two places. The entries model and the end of the MyHeritage import (ADR-0016) are both schema changes that will come soon.
- **Build a new database only through the steps, from the first schema.** Rejected: nothing could drift. But a person could no longer read the schema in one place with its comments. Also, each new dataset would go through each step. The test catches drift instead.
- **Build again from an export.** Write a GEDZIP with the code of the old app, then import it with the new app. Rejected: Rejections, Reminders and the Changes do not go into a GEDZIP (ADR-0013). Also, the old code is not there to run.
- **Compare the stored schema text with `SCHEMA_SQL`.** Rejected: `ALTER TABLE` writes the stored text again in its own way. So a migrated table would never read the same as a new table. Instead, the test compares what SQLite reads from it.
- **A migration library.** Rejected: the runner is a loop over a list. A library would add a dependency for that. It would also know nothing about the two processes or the copy.

## Consequences

- Each dataset gets one more import, into schema 1. After that, an upgrade of the app no longer needs a new import.
- A schema change is a commit that changes `SCHEMA_SQL`, adds a step to `MIGRATIONS` and passes the migration test.
- When the oldest migrated version goes up, its steps and `schema-<n>.sql` go. A new snapshot of that version takes their place.
- The merge still reads the database that it replaces, whatever its schema (ADR-0013). This is for a database from before schema 1, and for _Undo last import_. The app migrates a database that _Undo last import_ restored when it opens it next.

## Since

- On 2026-11-24, the oldest migrated version went up to 14, after each dataset was at 14. Steps 2–14 and `schema-1.sql` went, and `schema-14.sql` took their place. A database older than 14 needs a new import. Examples are a `db.before-migration.sqlite` copy, or a database that _Undo last import_ restored.

Amended 2026-12-04: the code moved in the layout change. `src/server/database/migrations.ts` is now `src/server/common/database/migrations.ts`.
