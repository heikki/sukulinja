# Someday

Known gaps and ideas. An item on this list is not a decision to build it. When we decide to build one, it moves to its own ticket under `.scratch/`. Delete an item freely when it no longer matters.

## More than one name per person

From the add-people spec (2026-11-11): a name at birth, a married name, a farm name. The `names` table can hold several rows per person, and the GEDCOM import fills them. The app can only show and edit one name, and new people get given names and a surname only.

## Merge two people who turn out to be one

From the add-people spec (2026-11-11). The duplicate check keeps new copies from being made meanwhile. The AI assistant spec also waits on this operation for its duplicate finding.

## Bring the people this tree lacks from another dataset

Heikki, 2026-12-02: read the MyHeritage export again into a new dataset, then bring in the people made in the old dataset that MyHeritage doesn't have. A list with check boxes could choose who to leave out. A simple import is enough: names, Facts and relationships, no sources. Heikki's idea: the AI assistant does it. It reads the other dataset, lists who is extra, and proposes them with the same operations a user adds people with. Each proposal can be ticked or left out. The assistant needs two new operations for that: read another dataset, and add a person with a relationship. Close to merging two people above. _Copy to a new dataset_ (`datasets/copy.ts`) already takes some people out, but only into a new dataset. People from the export carry MyHeritage's `uid` in both datasets, so the new people could find their relatives by it. ADR-0021 says no imports into a dataset that exists, so this needs a decision of its own.

## A Photo's title and date

From the photos spec (2026-11-11): give a Photo a title or a date. Heikki, 2026-12-02: a title or a description alone may be enough, and it should not wait on tagging.

## Add a Photo from a person's panel

From the photos spec (2026-11-11): add a picture from the person panel's _Photos_ section, linked to that person.

## Download every Volume of a Book at once

Left out of offline download (2026-11-09): download a whole parish or Book at once. The Settings list could take "Download every Volume of this Book".

## A Places list with rename

From the Place/Address work (2026-11-13): villages and farms are written in old and new spellings (e.g. "Wiikari" and "Viikari"), and the app has no operation to rename a place. The AI assistant would then get it as one more operation. Spellings only: saying two houses are one is a research conclusion, never a rename (ADR-0024).

## Shorten MyHeritage transcriptions

Heikki, 2026-11-13: not now, maybe later. A MyHeritage Transcription carries the whole household table, not just the entry the Citation is for. May fold into the Entries (ADR-0026).

## UI tuning round

Agreed 2026-11-12: once the big tickets are done, one round of UI tuning. Noted so far: the Scan viewer's bottom bar holds too much, and the church-book search and parish layout is messy.

## A kind changed in the Entry pane keeps its dates under other labels

An Entry's two dates are stored as `date` and `lifeDate` whatever its kind. So a baptism changed to a burial shows its Born as Died and its Baptised as Buried, and offers _Add fact: Death_ ticked. Found while building ADR-0037 (Heikki, 2026-11-26). Clearing them on a kind change would lose dates typed right when the kind was chosen wrongly; undecided.
