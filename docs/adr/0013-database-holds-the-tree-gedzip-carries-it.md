# The database holds the whole tree, and a GEDZIP carries it out and back

Condensed 2026-12-03. The parts that later ADRs removed are in the history at the end.

Before, the SQLite database of a dataset stored only what the chart and the person panel render. It dropped notes, causes of death, the rest of each source, and each fact tag outside the allow-lists of the import. Then the app discarded the GEDCOM that an import read. So nothing accurate was left to export from. Links to Astia were outside the tree, in a pins file. And the app was about to write genealogical data of its own: **Citations** made in the **Scan viewer**.

Now the database is the master copy of the dataset. A GEDZIP is how all of it leaves the app and comes back.

- **Each kind of GEDCOM data in the imports gets a table or a column.** The scope follows what real exports use, plus what the app adds. It is not the full GEDCOM 7 spec. The import lists each standard line that it could not store, by tag and count. The app does not keep the source file.
- **The import drops program-specific `_` lines**, with two exceptions that become standard. The app stores `_UID` as the `UID` of the person. The photo that `_PRIM` marks goes first in the order. GEDCOM 7 takes the first substructure of a kind as the preferred one.
- **Each person has a `UID`.** A person imported without one gets a new random UUID, and each export writes it. The spec does not promise that record ids (`@I1@`) stay the same from one file to the next. So only `UID` reliably identifies each person.
- **The app stores values in the GEDCOM 7 way**, whatever the version of the file:
  - the `FORM` of a file as a MIME type;
  - a language as its BCP 47 tag;
  - a calendar by its word (`JULIAN`, not `@#DJULIAN@`);
  - `@@` decoded;
  - the `PHRASE` of an enumeration as the value.

  The app stores an event line with nothing below it (`1 BIRT`) as the GEDCOM 7 `BIRT Y`. It does not store other empty lines, because they say nothing. A value outside the range of GEDCOM becomes the nearest valid value. The app stores the `QUAY 4` of MyHeritage as 3, and an `AGE` with no unit as years. The app shows neither. So the database holds only valid GEDCOM 7, and an export writes what is stored.

- **The schema contains no name of a source program.** Column names tell what a value is (`uid`, `book_page`), not who wrote it.
- **A Citation of an Image holds its link in the database.** Its Link names the Astia Image and the **Box** in pixels, as the GEDCOM `CROP` holds it. A Conversion turns a **Church-book reference** into such a Citation (ADR-0016, ADR-0040).
- **Reminders and Changes stay in the app.** A Reminder is a note to yourself, and a **Change** is a way back to an action in the app. Neither is part of the tree. Each has its own table, and no export writes it. As a `NOTE` in the GEDZIP, it would show in each program that gets the file.
- **Facts about Volumes stay outside the datasets.** **Page pins** and **Record ranges** describe the books of Astia, not a tree. So they stay in the **Volume facts** of the data folder, which each dataset reads (ADR-0030, ADR-0031).
- **The app migrates a database built by an older schema when it opens** (ADR-0018).
- **Export writes a GEDCOM 7 GEDZIP** (`gedcom.ged` and its media). It holds everything that the database holds, except Reminders and Changes.
  - Each Link becomes an `OBJE` under its citation. It points at an `OBJE` record for the JPEG of the Image in Astia, with its Volume and Image number as title, and the Box as its `CROP`.
  - A Match that nobody checked gets a `NOTE` that says so.
  - An import of that GEDZIP gives back the same dataset.
- **A round trip verifies it.** A test imports, exports and imports again, and must get the same tree. It runs on fixtures and, locally, on the real exports. It also fails if the import listed a line that it could not store. It also fails if a GEDCOM 7 validator (`@domorium/validator`) finds an error in the exported `gedcom.ged`.

## Considered options

- **Keep the cleaned import as the master, and SQLite as a display copy** (one GEDZIP for each dataset, which loses nothing by design). Rejected: the app would have to write its own changes into a file and build the database again from it. The person works on the tree in the app, so the master copy belongs there.
- **One row for each GEDCOM line, with the current tables built again from those rows.** Rejected: it loses nothing, but each read and each change goes through a generic tree, not through tables that say what they hold.
- **Keep the remaining data as JSON next to typed tables.** Rejected: there would be two places to keep in step on each change.
- **Keep the links to Astia as notes about a record in a pins file, put over the citations at read time.** Rejected: the database would not match the GEDZIP. A citation made in the app would hold its link differently from an imported citation.
- **Keep `_PRIM` in the GEDZIP, declared in the header.** Rejected: when the photo goes first, standard GEDCOM says the same thing.
- **Store a Box as fractions of the Image, with the pixel size of the Image next to it.** Rejected: GEDCOM 7 has no line for the size of an Image, so a GEDZIP could not bring it back.

## Consequences

- The vision pass and the Scan viewer write Links into the database of the dataset. Page pins and Record ranges stay in the Volume facts.
- A Link in one dataset does not make the estimates of another dataset better through Record ranges.
- The schema grows when the import of a new export lists lines that it could not store. Until then, the round-trip test fails.

## History

- A re-import merged a new export into the dataset by `UID` and `original_page`, with _Undo last import_. ADR-0021 removed it: an import only makes a new dataset.
- A second export wrote a GEDCOM 5.5.1 `.ged` for MyHeritage. ADR-0021 removed it: nothing goes back to MyHeritage.
- A **Rejection** had its own table. ADR-0030 removed it (schema 10).
- A Mark moved the `PAGE` of a reference to `original_page` and wrote the Astia address in its place. ADR-0039 removed `original_page` (schema 17). The `page` of a reference is always its own.
- `NOTE Added in Sukulinja` marked a citation from the app. ADR-0038 removed it (schema 16).
