# What the app made is told by what it holds

This amends ADR-0016, ADR-0017 and ADR-0020.

`added_in_app` marked a Citation and a Tag as made by the app. A GEDZIP carried it as `NOTE Added in Sukulinja`, so an import could read it back. Since ADR-0021, an import only makes a new dataset, and each Citation that the app makes cites an Entry (ADR-0026). Heikki (2026-11-26): the flag is not necessary, and the app does not have to read older GEDZIPs as before.

So schema 16 drops the column from both tables.

- **A Citation belongs to the app when it cites an Entry** (`entry_id IS NOT NULL`). A converted reference also cites one. A Citation without an Entry, whatever its Link, is a reference or an imported citation.
- **A Tag is a media link of a person with a Box.** The unique index over Tags is over those links. The `CHECK` goes with the column. An import makes the `CROP` of a person the Box of the link of that person. It does not make a Tag next to a plain link. So a GEDZIP comes back as the app wrote it.
- **The export writes no `NOTE Added in Sukulinja`**, on citations or on the `OBJE` records of Tags. An import reads such a note in an older GEDZIP as any other note.

## Consequences

- An import gathers a hand Box with no Entry into an Entry, as a hand Mark with a Box makes one in the app. A Conversion gathers only the Citations that it converted. Only a new Entry of these Citations merges into an older Entry. Two older Entries stay apart (2026-12-03).
- The removal of the Tag of an imported person also removes the link of that person to the Photo, as for a Tag made in the app. The plain link that ADR-0020 left behind is only in datasets imported before.
- No dataset at schema 15 held a Citation with the flag of the app and no Entry (checked 2026-11-26). So the step converts none.
