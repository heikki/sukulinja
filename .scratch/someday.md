# Someday

Known gaps and ideas. An item on this list is not a decision to build it. When we decide to build one, it moves to its own ticket under `.scratch/`. Delete an item freely when it no longer matters.

## More than one name per person

A name at birth, a married name, a farm name. The `names` table can hold several rows per person, and the GEDCOM import fills them. The app can only show and edit one name, and a new person gets given names and a surname only.

## Merge two people who turn out to be one

The duplicate check stops new copies, but two people already in the tree cannot be made one. The AI assistant's duplicate finding waits on this operation.

## A Photo's title

Give a Photo a title or a description, with or without tagging.

## Who made a transcription

A Citation's transcription can be the person's own reading or MyHeritage's index text. Store which, as Provenance does for pins. Good practice copies an entry as written and gives a summary or translation apart. Needs a schema change. From the citation-practices note, Heikki, 2026-11-11.

## Searched, nothing found

Record a search of a Volume (its years or Images) for a person and a question, also when it finds nothing. The GPS asks for a reasonably exhaustive search, and the record stops a second pass of the same book. A Reminder says "come back", not "searched". From the citation-practices note, Heikki, 2026-11-11.

## The date a source was viewed, in the export

Write the date a Citation was made into the export, as "viitattu 11.11.2026" in `PAGE` or a `NOTE`. GEDCOM's `DATA`/`DATE` is the entry's date, not this one. The Change log has the date already. From the citation-practices note, Heikki, 2026-11-11.

## Hide living people in the export

An export choice that leaves out people who may be living, or writes them as "Living". It matters when a tree goes to MyHeritage or to someone else. The assistant's Living people rule gives the limit. From the citation-practices note, Heikki, 2026-11-11.

## The state of the dataset chooser in a store

Move the list, import, export and confirmed actions of `client/components/app/index.ts` into a store under `client/state`, tested with a fake LifecycleApi. Now the logic is about 80 lines and nothing shares it, so a store adds little. Do it when the chooser gets more logic, or a bug needs a test without the DOM. From the refactoring review, 2026-12-02.

## Split the Citations into two contexts

`server/citations/` holds about 120 files. About 45 are about church books and scans: Astia, Storage, Volume facts, the Person's books and the Book list. About 40 are the Citations themselves. The 30 MyHeritage files stay (ADR-0030). A `server/books/` context could take the church books and scans, with its own glossary section. This is a domain decision, not only a move. From the layout review, 2026-12-03.

## Remove the two import cycles of the server

2026-12-03, client import-cycle review. `test/folder-cycles.test.ts` lists two known cycles. `server/datasets` (`services.ts`, `records.ts`) imports citations, facts, persons and photos, and they import `datasets/records.ts` again. Inside the Citations, `citations.ts`, `annotations.ts`, `app-citations.ts`, `entries/` and `myheritage/` import each other. Remove a cycle from the list in the test when it is gone.
