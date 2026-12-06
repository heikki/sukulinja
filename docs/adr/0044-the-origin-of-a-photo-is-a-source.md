# The Origin of a Photo is a source

Heikki scans old photos from the albums of relatives. He wants to remember where each scanned photo came from, for example the photo album and the box of loose photos of his uncle. GEDCOM 7 has no album. An OBJE record has FILEs, identifiers (REFN, UID, EXID), notes and source citations (SOUR). MyHeritage exports albums with its own `_ALBUM` tag, and the MyHeritage import drops it.

Heikki decided (2026-12-06):

- **The Origin of a Photo is a source that the Photo cites.** For example, "Sedän valokuvat" is a source, and each Photo from those albums cites it. The citation has no PAGE. GEDCOM 7 lets an OBJE record cite a source, so the export writes `1 SOUR @S…@` under each OBJE record of the Photo, and the import reads it back. Other programs show it as a source.
- **A source is an Origin when a Photo cites it.** Nothing else marks it. A Photo has one Origin at most, as a paper photo comes from one place. So the Origins work as folders.
- **The person types the title.** A source with that title becomes the Origin, else the app makes a new source with an `@ORIGIN_n@` xref. When the last Photo leaves such a source, the source goes, unless a Citation or an Entry uses it. So a mistyped title does not stay. A source of the tree stays. A source with no title is no Origin, because the person names an Origin by its title.
- **The Photos view filters by Origin.** Its bar has a mode switch, as the bars of the Volumes and Reminders tabs: _All_, _No origin_ and an Origin button. The Origin button opens the list of the Origins and then shows the title of the chosen one. So the bar stays short with many Origins or long titles. _Add photos…_ asks one Origin for all the new Photos. A Photo that the dataset had keeps its Origin.
- **A right-click on a Photo of the list opens its menu, with _Origin…_**, as the menu of the Photo viewer. Its foot counts the Photos and has _Choose_. In the Choose mode, a click or a drag over the list chooses Photos. A right-click on a chosen Photo opens the menu for all the chosen Photos. Heikki did not want ⌘-click or shift-click, or the actions in the bar or the foot.
- **The Photo viewer shows the Origin** under the people, and its menu has _Origin…_.

## Considered options

- **A REFN with TYPE "album".** Rejected: the REFN of a record identifies that record, so one REFN on many Photos stretches its meaning. Other programs show it as a reference number, not as an album.
- **A `_ALBUM` tag, as MyHeritage writes it.** Rejected: other programs ignore it.
- **A source with `REPO` > `CALN` > `MEDI PHOTO`.** Rejected: MEDI is allowed only under a call number of a repository. The app would have to make up both.
- **A `SOUR @VOID@` with the title in PAGE.** Rejected: each Photo would hold its own copy of the title, and other programs would show no common source.

## Consequences

- Schema 19 adds `media.source_id`, with ON DELETE SET NULL.
- `PhotoRow.origin` is the title of the source, or null. `origins` lists the titles, and `setOrigin` gives Photos an Origin.
- A change of the Origin is a Change on nothing that names the Photo.
- The sync brings the Origin with the Photo, by the title of the source. So the photos part can make the source of an Origin here, also when the sources part is not chosen. The sources part of a sync and the copy of a dataset keep a source that a Photo cites.
- The MyHeritage `_ALBUM`, `_PLACE`, `_DATE` and `_MEDI` tags are still dropped. The kind of the media (MEDI, for example TOMBSTONE) is not stored. Photos of tombstones are on the someday list.
