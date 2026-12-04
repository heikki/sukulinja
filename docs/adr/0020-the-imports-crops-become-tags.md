# The import's crops become Tags

ADR-0038 amends this ADR: `added_in_app` is gone. A Tag is any link of a person with a Box.

Amended 2026-12-04: a deleted Tag also deletes the link of the import, so the person leaves the Photo. The link stayed only because a re-import would bring it back, and ADR-0021 ended re-imports. Heikki reported that the person stayed in the Photo after the delete.

ADR-0017 made a Tag a media link of a person made in the app, next to the links that an import makes. A MyHeritage export marks the faces of people with a `CROP` on their link. So a Photo had two kinds of Box: those of the import, which the person could not edit, and the Tags. An edit of a Box of the import made a Tag that stood in for it. Heikki (2026-11-11): Tags should replace the MyHeritage crops, so that there are not two systems side by side.

So each Box is a Tag.

- **An import makes the `CROP` of each person into the Tag of that person.** The link stays as the export has it, without the Box. The Tag is a separate link, in an `OBJE` after the other links of the person, as for a Tag made in the app. A link to a record with a note that the app added it is still the Tag itself (ADR-0017). So a GEDZIP comes back as the app wrote it. The link of a family, an event or a citation keeps its `CROP`, because nothing tags them.
- **A re-import keeps the Tags of the dataset, not the crops of the export.** Where the dataset already had the person in the Photo, with or without a Tag, the app drops the `CROP` of the new export for that person. The Tag of the dataset goes back. So a Tag that the person moved or removed stays that way. A `CROP` on a link that is new to the dataset becomes its Tag. So the app leaves out a crop that changes later in MyHeritage (Heikki chose this, 2026-11-11). The MyHeritage import will stop in any case, and the 5.5.1 export leaves out photos.
- **Schema 2 converts a dataset** (ADR-0018). Each link of a person with a `CROP` gets a Tag with that Box, unless the person already has a Tag there. The link loses the `CROP`. A database from before schema 1 that merges into a re-import gets its crops as Tags in the same way.
- **Only Tags give a Box.** The people of a Photo and the portrait take the Box of a person from the Tag of that person. A person of a Photo no longer says if it is a Tag, because a Box always is. Each Box offers _Edit_ and _Delete_. When the person deletes the Tag, the person of the Tag stays linked to the Photo without a Box, where the import linked them (amended 2026-12-04, see above).

## Considered options

- **Keep the crops of the import, and let a Tag stand in for one** (the step before this). Rejected: there were two kinds of Box, and a deleted Tag brought back the Box of the import.
- **The crop of MyHeritage has priority on a re-import.** Heikki rejected this: the next import would lose a Tag that the person edited in the app.
- **Drop `added_in_app`, because a Tag is any link of a person with a Box.** Rejected for now: the column says the same thing as the Box. But its removal builds `media_links` again. Also, the column still tells the Tag of a GEDZIP from a plain link when the app writes it back. It can go with the next rebuild of the table.

## Consequences

- Schema 2: datasets migrate when they open.
- `PhotoPerson.tagged` is gone. `box !== null` means a Tag.
- A GEDZIP writes each Tag, also those from MyHeritage, with `NOTE Added in Sukulinja`.
