# Sukulinja is the tree's master copy, and the MyHeritage import ends

_ADR-0030 amends this ADR: the `rejections` table is gone (schema 10)._

_ADR-0030 amends this ADR: the MyHeritage import and `citations/myheritage/` stay, as a way in for other people._

ADR-0013 made the database the master copy of the dataset, but only of what the app adds. The tree itself (its people, families and Facts) came from the source program, and a re-import took that part from the new export. That is why the app cannot edit a Fact, delete an imported Citation or delete a converted Citation (ADR-0016). The next MyHeritage import would bring it back. Heikki decided (2026-11-11) to cut the MyHeritage connection. The person must be able to add, edit and delete Facts in the app, and to add people to the tree.

So now the person works on the tree only in Sukulinja.

- **No more imports into a dataset.** An import into a current dataset would take the tree from the export and lose the edits from the app. The MyHeritage conversion (`import/myheritage.ts`) can still read an export into a new dataset, until it is removed.
- **The person can edit everything in the tree.** Facts come first, then people, names and relationships. Each edit writes a **Change** (ADR-0013). The Changes now also stand in for the history that the source program kept.
- **The person can delete an imported Citation**, and also a converted Citation (the deferral of ADR-0016 is lifted), because nothing brings it back. `added_in_app` stays as provenance, written as `NOTE Added in Sukulinja`. But it no longer decides what the person can delete.
- **The Church-book references stay until they get a Mark.** There are about 3 200 of them in ylonen (2026-11-11), and 1 450 of them have a Match. They still reach their scans through `citations/myheritage/`, and a Mark at the entry still converts them (ADR-0016). The folder, `link_by = 'vision'` and `rejections` go when no reference is left, as ADR-0016 says. They no longer wait for the end of the import.
- **The GEDZIP export is the backup and the way out.** It does not change. It holds the full tree and what the app made, except Rejections, Reminders and the Changes.

## Considered options

- **Continue with re-imports, with a merge that handles conflicts** (the deferred option of ADR-0013). Rejected: MyHeritage stays the master only if the person makes each correction there. But Heikki wants to do that work in the app. A merge of two edited trees is a lot of code for a round trip that nobody makes.
- **Keep MyHeritage as the master, and add only Citations and Tags in the app.** Rejected: that is the current state of the app, and it prevents the edit of Facts.
- **Remove `citations/myheritage/` with the import.** Rejected: the references without a Mark would lose their way to the scans, and the Matches with them.

## Consequences

- **An import only makes a new dataset** (Heikki, 2026-11-11). The merge, _Undo last import_ and the import review go. The app restores a GEDZIP backup as a new dataset. The GEDCOM 5.5.1 export for MyHeritage also goes, because nothing goes back there.
- The **Fact** of the glossary no longer says that the app does not edit a Fact. The sentence "a re-import keeps it" of the **Annotation** goes with the re-import.
- The import converted the new references of a converted record. That has nothing left to do, and it goes with the import.
- MyHeritage made RESI Facts with no place from record matches (`.scratch/citation-practices/fact-citations.md`). The person can now delete them permanently with a one-time script. That is a separate decision.
