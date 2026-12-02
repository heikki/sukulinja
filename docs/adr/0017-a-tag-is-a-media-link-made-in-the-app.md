# A Tag is a person's media link made in the app

ADR-0020 amends this ADR: each Box is a Tag, also the crops of the import. ADR-0038 also amends it: `added_in_app` is gone.

A **Tag** says who is where in a Photo: the Photo, the person and the **Box** of the person. The person makes it in the Photo viewer, and moves and removes it there. A re-import must keep it (ticket photos/02). An import already stores the same shape. An `OBJE` link of a person with a `CROP` is a `media_links` row. The face crops of MyHeritage come in this way, and the GEDZIP export writes them back in the same way.

Now a Tag is such a row, with a mark that it belongs to the app.

- **`media_links.added_in_app`**, as on citations. A Tag is on a person and always has its Box (a `CHECK`). A person has at most one Tag on a Photo (a unique index over the Tags). The person can move or remove only Tags. A link that an import made, with or without a Box, belongs to the export.
- **Each reader of the photos of a person reads Tags without a change.** These readers need no second table: the _Photos_ of the person, the people of a Photo, the portrait, the `OBJE` links of the export, and the rule that a `media` row with no link is a Photo linked to nobody. A Photo with only a Tag is linked to the person of the Tag.
- **A Tag stands in for the Box of the import.** An edit of a Box from the import makes a Tag of the person there (Heikki, 2026-11-11: _Edit_, as on a Citation). The link of the import stays as it was. So the next import cannot undo the edit. The app shows the Box of the Tag wherever it shows the Box of the person. The person can delete only a Tag, because the Box of the import would come back with the next import. The person can also tag someone who has a link without a Box. The Tag then gives that person a Box.
- **The portrait** stays the first photo of the person, cropped to the Box of the person on it. This is the Box of the Tag, or else the `CROP` of the import. When the person chooses a portrait, the app puts the Tag of the person on it first among the links of the person. So the export also writes it first.
- **A Tag is a Change on its person.** The file name of the Photo names it: tagged, moved or removed.
- **The GEDZIP export writes a Tag as an `OBJE` link of the person with its `CROP`.** The link goes to an `OBJE` record of its own with `NOTE Added in Sukulinja`. The import reads that note back into `added_in_app`. The 5.5.1 file for MyHeritage leaves out photos, as before.
- **Re-import** (ADR-0013): the part of a Photo from the export (its file, links and crops) comes from the new export. Each Tag goes back onto the same person, by `UID`, and onto the same Photo, by its `original_path`. Photos are already found again across imports in this way. As before, the Tag stands in for the Box that the new export gives the person there. When the new import already has the Tag, from a GEDZIP, the app does not make it two times. The app lists a Tag whose person or Photo is gone before you confirm.

## Considered options

- **A separate table, `tags`, with the Photo and the person as key.** Rejected: it does not store less. The `object_order` and `sort_order` of a link row are numbers that it needs in any case to write the links in order. Also, each reader of the photos of a person would read two tables: the panel, the Photo viewer, the portrait, the export, and the rule of the merge and the export for a Photo linked to nobody.
- **Mark the link of the import with the Box of the Tag.** Rejected: a re-import takes the links of the export from the new export. So the Box would be lost, or the app would have to tell it apart from the crop of the export.
- **Write a Tag without the note.** Rejected: a new import of a GEDZIP would turn each Tag into a link of the export, which the person cannot move or remove.

## Consequences

- Schema 11: each dataset gets a new import, which merges as ADR-0013 says.
- `ImportReview` counts the Tags that the import keeps.
- A Photo whose Tags are all removed, and that nothing else links, stays as a Photo linked to nobody.
