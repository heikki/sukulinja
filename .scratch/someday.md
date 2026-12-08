# Someday

Known gaps and ideas. An item on this list is not a decision to build it. When we decide to build one, it moves to its own ticket under `.scratch/`. Delete an item freely when it no longer matters.

## More than one name per person

A name at birth, a married name, a farm name. The `names` table can hold several rows per person, and the GEDCOM import fills them. The app can only show and edit one name, and a new person gets given names and a surname only.

## Merge two people who turn out to be one

The duplicate check stops new copies, but two people already in the tree cannot be made one. The AI assistant's duplicate finding waits on this operation.

## Who made a transcription

A Citation's transcription can be the person's own reading or MyHeritage's index text. Store which, as Provenance does for pins. Good practice copies an entry as written and gives a summary or translation apart. Needs a schema change. From the citation-practices note, Heikki, 2026-11-11.

## Searched, nothing found

Record a search of a Volume (its years or Images) for a person and a question, also when it finds nothing. The GPS asks for a reasonably exhaustive search, and the record stops a second pass of the same book. A Reminder says "come back", not "searched". From the citation-practices note, Heikki, 2026-11-11.

## The date a source was viewed, in the export

Write the date a Citation was made into the export, as "viitattu 11.11.2026" in `PAGE` or a `NOTE`. GEDCOM's `DATA`/`DATE` is the entry's date, not this one. The Change log has the date already. From the citation-practices note, Heikki, 2026-11-11.

## Hide living people in the export

An export choice that leaves out people who may be living, or writes them as "Living". It matters when a tree goes to MyHeritage or to someone else. The assistant's Living people rule gives the limit. From the citation-practices note, Heikki, 2026-11-11.

## The state of the dataset chooser in a store

Move the list, import, export and confirmed actions of `client/dataset-list/index.ts` into a store under `client/common/state`, tested with a fake LifecycleApi. Now the logic is about 80 lines and nothing shares it, so a store adds little. Do it when the chooser gets more logic, or a bug needs a test without the DOM. From the refactoring review, 2026-12-02.

## A family's citation in an Entry

A Conversion puts every citation of the record into its Entry, also a citation of a family. The Entry module now leaves that Citation out of the people of the Entry (2026-12-03). It still has gaps: the Change log writes nothing for it, because a Change is about a person. A replacing Entry removes it. When the last person goes, the Entry stays with only that Citation. Decide if a family's citation belongs in an Entry at all.

## The NDJSON reader drops a last line with no newline

`client/common/data/dataset-api/ndjson.ts` gives an event only after its newline. The server always ends each event with one, so nothing is lost today. A stream that stops without a newline loses its last event.

## A change between the Entry pane check and the save

The server checks the Entry pane before a Place entry, and `editNow` checks again. A change from another window between the two can let a Conversion happen before the second check refuses the save. No unchecked data is saved. A real fix needs a lock on the dataset for the whole write. From the Entry review, 2026-12-03.

## Check the page logic of an Entry

The Page field of an Entry should give the page where its Box is. Now the pane fills it from the page numbering of the Image, a typed page wins, and a Box moved to another Image takes the page of that Image or an empty page (2026-12-04). Check that these rules give the right page in real use, also when the numbering is not sure. Heikki, 2026-12-04.

## Change the page during the edit of an Entry

Let ←/→, Home, End and the Image number show another Image of the same Volume while a Box is pending, with no "discard or keep" question. The Box stays on its Image until Move entry puts it on the new one. Needs a "Box on Image N" note with a way back, Save only on the Image of the Box, and Esc that first goes back to the Box. The arrow keys are blocked during an edit only because each step now asks that question. Weighed with Heikki, 2026-12-04, not decided.

Heikki is not sure that the present way is intuitive (2026-12-05). To move an Entry, a person must first leave the edit, go to the other Image, and only then choose Move entry.

## Remove a person who is linked to a Photo without a Tag

An import can link a person to a Photo with no Box. The Photo viewer lists that person in People here, but offers no way to remove them. Only a Box has a Delete. The workaround is to tag the person, then delete the Tag, because a deleted Tag also removes the link (2026-12-04). A Remove item on the row in People here would do it directly. In ylonen, 7 such links had no Tag (2026-12-04). Heikki, 2026-12-04.

## An Add source link in the Sources list

An "Add source" link in the Sources list of a person. It might open the Volume picker. There the person picks a church book of the parish, browses it, and maybe finds the reference. The idea is rough, and nothing is decided. Do not build it yet. Heikki, 2026-12-05.

## A line of descent in one column

In the chart, a line of descent with one shown child in each couple steps one card to the right in each generation. The child stands under the line between the parents. So a long line takes much width. The idea: when nothing else needs the width, the chart stacks such a line in one column. Then the whole line fits in the width of one couple, two cards. Not decided. Do not build it yet. Heikki, 2026-12-05, with a screenshot of five generations.

## Map coordinates of a place

Store map coordinates with a place. GEDCOM has them as `PLAC` > `MAP` > `LATI`/`LONG`. A Citation often names a farm and a parish, for example Tuorila, Väisälä, Haukivuori. Often the farm is still on the map, so the place can get its exact coordinates. A map helper in the app would help to find the place and pick its point. Not decided. Heikki, 2026-12-06.

## Photos of tombstones

Bring photos of tombstones into the app. GEDCOM gives the kind of a media file as `FILE` > `FORM` > `MEDI`, and `TOMBSTONE` is one of its values. The GEDCOM way links the photo to the burial (`BURI`) of each person on the stone. The place of the burial is the cemetery. The database can already link a Photo to a Fact, but the app has no way to make that link. A Tag on each name on the stone marks the people, as on other Photos. Not decided. Heikki, 2026-12-06, during the design of photo albums.

## Photos grouped by decade

The Photos view could show a heading for each decade of the Timeline. A Photo with no date would go under the heading of the Photos around it. From the photo-dates work, 2026-12-07.

## The age of a person in a Photo

The Photo viewer could show the age of each tagged person, from the date of the Photo and the birth date of the person. An estimated date gives an estimated age. From the photo-dates work, 2026-12-07.

## The MyHeritage date "29 NOV 2017" on photos

In Heikki's export, 8 photos with no title have the `_DATE` "29 NOV 2017". It is likely the date of the upload, not of the picture. The import keeps it now, so these Photos go to the end of the Timeline. An import could drop this date, or a check could list the Photos that have it. From the photo-dates work, 2026-12-07.

## Other names from MyHeritage

MyHeritage writes `_MARNM`, `_AKA` and `_FORMERNAME` under `NAME`. Check if the import keeps them, or drops them with no word. From the photo-dates work, 2026-12-07.

## The old files of replaced Photos

A replace keeps the old file in the media folder (ADR-0048). A cancelled comparison also leaves its file there. A clean-up could remove the media files that no Photo uses. From the photo-versions work, 2026-12-08.

## A sync after a replace of a Photo

A sync matches the Photos of two datasets by their files. After a replace in one dataset, the sync from the other dataset sees another Photo. The Photo could remember its old files, so that a sync still finds its twin. From the photo-versions work, 2026-12-08.

## The comparison of a new version in a Worker

The comparison of a new version runs on the thread of the server for about 0.7 s. Other requests wait during that time. A Worker could run it. From the photo-versions work, 2026-12-08.
