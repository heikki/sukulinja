# A Photo has its own title and description

Heikki wants to name a Photo and to write about it, also when no one is tagged in it. Before this, a Photo had no text of its own. The import kept the TITL of each link to a Photo on that link, and the NOTEs of an OBJE on the first link. The app showed neither. A Photo with no link lost its TITL and NOTE.

His real data (2026-12-07) showed that the TITL is the title of the photo itself. MyHeritage writes the same TITL on each person link to a photo. In one dataset, 111 of 173 photos had a title, and no photo had different titles on its links.

Heikki decided (2026-12-07):

- **A Photo has a title and a description.** The title is one line. The description is free text with lines. Both belong to the Photo, not to a link.
- **GEDCOM 7 holds them in the OBJE record.** The export writes the title as the TITL of each FILE, and the description as a NOTE of the record. The export writes one OBJE record for each holder of a Photo, so each record has the texts. The import reads the TITL of a link, of the OBJE, or of the FILE, in that order. The NOTEs and SNOTEs of an OBJE become the description, with a blank line between them. The first title and description that a Photo gets stay.
- **The links lose their title and their notes.** Schema 21 moves them to the Photo. The Photo gets the title of its oldest link with a title. The notes of its links become its description. A Citation on such a note goes, because a description has no Citations.
- **The Photo viewer and the Photos view change them.** The menu of a Photo has _Title…_, with a form for both texts. The Photo viewer shows them over the Origin. The Photos view shows the title only on a hover, because Heikki wants no text under a thumbnail.
- **A row of Changes on a Photo names its title**, in the place of the file name that it showed before.

## Considered options

- **Keep the title on each link.** Rejected: the title then has many copies, and a Photo with no link has no place for it.
- **Keep the description as notes of the Photo.** Rejected: a note in the app is a note of a person or a Fact, with its own form. A Photo needs one text, as other programs show it.

## Consequences

- `media.title` and `media.description` are new. `media_links.title` is gone. A note cannot be on a media link.
- `PhotoRow` has `title` and `description`, and `describePhoto` sets both.
- A change of a text is a Change on the Photo alone, as for its Origin. A new edit of the same text replaces the last Change.
- The sync brings the texts with the Photo.
- The MyHeritage `_DATE` and `_PLACE` of a photo are still dropped. ADR-0047 later keeps them.
