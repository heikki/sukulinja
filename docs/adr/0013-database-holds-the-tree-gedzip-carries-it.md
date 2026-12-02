# The database holds the whole tree, and a GEDZIP carries it out and back

_ADR-0030 amends this ADR: the `rejections` table is gone (schema 10)._

ADR-0039 amends this ADR: `original_page` is gone. A Mark does not change the page of a reference.

Before, the SQLite database of a dataset stored only what the chart and the person panel render. It dropped notes, causes of death, the rest of each source, and each fact tag outside the allow-lists of the import. Then the app discarded the GEDCOM that an import read. So nothing accurate was left to export from. Links to Astia were outside the tree, in `data/pins.local.json`. And the app was about to write genealogical data of its own: **Citations** made in the **Scan viewer**.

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

- **The schema contains no name of a source program.** Column names tell what a value is (`uid`, `original_page`), not who wrote it.
- **The app writes a Mark into the citations.** A Mark of the record of a **Church-book reference**, by hand or by the confirmation of a **Match**, writes the link into each citation of that record:
  - `page` becomes the address of the Astia Image.
  - `original_page` keeps the earlier `PAGE`.
  - The app adds a multimedia link to the JPEG of the Image, with its **Box** in pixels, as the GEDCOM `CROP` holds it. The viewer and the vision pass scale it when they have the Image open.
  - When the person clears the Mark, `original_page` goes back.
  - A Match that nobody checked keeps its `page`. It adds the link with a note that says that nobody checked it.
  - **Rejections** have no GEDCOM form, so they get their own table.
- **Reminders stay in the app.** A Reminder is on a person, a Citation or an Image. It is a note to yourself, not part of the tree. So, like a Rejection, it has its own table, and no export writes it. As a `NOTE` in the GEDZIP, it would show in each program that gets the file.
- **The Changes stay in the app.** A **Change** is one action in the app that changed the dataset: a Mark, a Discard, a Citation made or deleted, an import, its undo, or a Volume switched to a new filming. It is a way back to where the action occurred, not part of the tree. Like a Reminder, it has its own table. It is on a person, a Citation, an Image, the Photo of a Tag or nothing. No export writes it. The merge of a re-import carried each Change as it carried a Reminder. _Undo last import_ restored the Changes from before the import. (ADR-0021 removed both.)
- **Facts about Volumes stay shared.** **Page pins** and **Record ranges** describe the books of Astia, not a tree. So they stay in one local file that each dataset reads, next to the shipped files. A Mark that gives a Page pin still saves it there.
- **A re-import merges, by stable ids.** (ADR-0021 removed this: an import only makes a new dataset, so none of this list applies now.) The part of the source program comes from the new export. A citation records if the app made it (`added_in_app`). Citations made in the app go back to the same person, by `UID`, or by record id for a file with no `UID`s.
  - **Match of a citation:** an imported citation counts as the stored citation when it has the same person, the same source, and the same `PAGE` as the stored `original_page`. The app uses `page` instead if the citation never got a Mark, or if the export now gives the Astia address. The app keeps the stored citation, with its Mark, so it makes no duplicate. It keeps `page` and `original_page` as stored. It never calculates them again from the new `PAGE`, because after a round trip through MyHeritage that is already the Astia address. Citations that are the same in all three are paired in order, the first with the first. A Citation converted from a reference stands for the reference under another source (ADR-0016).
  - **Duplicates:** when the new export also has a Citation that the app made, the app drops its own Citation. Its link moves to the imported Citation.
  - **Their sources:** a Citation made in the Scan viewer cites the source record of its Volume, with the label of the Volume as title. Nothing marks the source itself as from the app. When the new export does not have the source, the app copies it in one time and attaches the Citations to it again. This occurs after a re-import with no upload between. The app never brings back a source that only imported citations cite. So a source that the person removed in the source program stays removed.
  - **Reminders** go back to the same person. A Reminder on a citation, as an older app kept them, goes onto its person. A Reminder on an Image goes back as it was.
  - **Before the merge:** the app lists what it cannot attach again before you confirm.
  - **Undo:** the import keeps the database from before it, and the photos that only that database names. _Undo last import_ restores them.
- **The app migrates a database built by an older schema when it opens** (ADR-0018). A database from before that change does not open. Since ADR-0021, the only way is to delete it and import it again as a new dataset.
- **Export writes a GEDCOM 7 GEDZIP** (`gedcom.ged` and its media). It holds everything that the database holds, except Rejections, Reminders and the Changes.
  - Each Mark becomes an `OBJE` under its citation. It points at an `OBJE` record for the JPEG of the Image in Astia, with its Volume and Image number as title, and the Box as its `CROP`. A Mark of only a Volume is a `NOTE` that names it.
  - `original_page` becomes `NOTE Original page: <url>`.
  - A Match that nobody checked gets a `NOTE` that says so. A citation made in the app gets `NOTE Added in Sukulinja`.
  - An import of that GEDZIP gives back the same dataset. It reads those notes back into their columns.
  - A second export writes a GEDCOM 5.5.1 `.ged` for MyHeritage, with no photos, and links without Boxes, because 5.5.1 has no standard crop. ADR-0021 removed it: nothing goes back to MyHeritage.
- **A round trip verifies it.** A test imports, exports and imports again, and must get the same tree. It runs on fixtures and, locally, on the real exports. It also fails if the import listed a line that it could not store. It also fails if a GEDCOM 7 validator (`@domorium/validator`) finds an error in the exported `gedcom.ged`. A person checks the MyHeritage `.ged` one time, with an upload as a new tree.

## Considered options

- **Keep the cleaned import as the master, and SQLite as a display copy** (`source.gdz` for each dataset, which loses nothing by design). Rejected: the app would have to write its own changes into a file and build the database again from it. A re-import would still overwrite the file. The person works on the tree in the app, so the master copy belongs there.
- **One row for each GEDCOM line, with the current tables built again from those rows.** Rejected: it loses nothing, but each read and each change goes through a generic tree, not through tables that say what they hold.
- **Keep the remaining data as JSON next to typed tables.** Rejected: there would be two places to keep in step on each change.
- **Keep Marks as notes about a record in `pins.local.json`, put over the citations at read time.** Rejected: the database would not match the GEDZIP. A citation made in the app would hold its link differently from an imported citation.
- **Keep the source URL in `PAGE`, and add the Astia link next to it.** Rejected: the citation should show what it now cites, the Astia Image. `original_page` keeps the match of the re-import working.
- **Write `PAGE` as the spec suggests, `Image: 232, Page: 463`, with the link only in the `OBJE`.** Deferred: a URL in `PAGE` is valid GEDCOM 7. It opens the scan from the 5.5.1 import of MyHeritage, which has no `CROP`. A re-import also matches the citation by it. The app stores everything that the recommended form needs (the Image in the link, the page in the text of the citation). So a later change can convert each citation automatically.
- **Replace on re-import.** Rejected: it would lose each Citation made in the app.
- **A full merge with conflict handling.** Deferred: nothing edits imported data yet, so the changes of the app are only additions. This merge can be the base for it when there is something to conflict.
- **Keep `_PRIM` in the GEDZIP, declared in the header.** Rejected: when the photo goes first, standard GEDCOM says the same thing.
- **Store a Box as fractions of the Image, with the pixel size of the Image next to it.** Rejected: GEDCOM 7 has no line for the size of an Image, so a GEDZIP could not bring it back.

## Consequences

- The vision pass and the Scan viewer write Marks into the database of the dataset, not into `pins.local.json`. A one-time script moves the current pins into the citations, and then the script is deleted. Page pins and Record ranges stay in a shared file.
- A Mark in one dataset no longer makes the estimates of another dataset better through Record ranges.
- The app stores a Box in pixels. Older Boxes were fractions. The app converts them with the size of the Image when they move into the citations.
- After a Mark, the app reads the record number of a citation again through `original_page`.
- The first name of the column was `imported_page`, and its note was `Imported page:`. A one-time script moved the databases from before the rename. The app no longer reads the old column and note.
- The schema grows when the import of a new export lists lines that it could not store. Until then, the round-trip test fails.
