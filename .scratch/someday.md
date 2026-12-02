# Someday

Known gaps and ideas. An item on this list is not a decision to build it. When we decide to build one, it moves to its own ticket under `.scratch/`. Delete an item freely when it no longer matters.

## More than one name per person

A name at birth, a married name, a farm name. The `names` table can hold several rows per person, and the GEDCOM import fills them. The app can only show and edit one name, and a new person gets given names and a surname only.

## Merge two people who turn out to be one

The duplicate check stops new copies, but two people already in the tree cannot be made one. The AI assistant's duplicate finding waits on this operation.

## Bring the people this tree lacks from another dataset

Read the MyHeritage export again into a new dataset, then bring in the people made in the old dataset that MyHeritage doesn't have. A simple import is enough: names, Facts and relationships, no sources. The AI assistant could do it: it reads the other dataset, lists who is extra, and proposes each person with the operations a user adds people with. Each proposal can be accepted or left out. People from the export carry MyHeritage's `uid` in both datasets, so the new people can find their relatives by it. Each person is an ordinary Change, so ADR-0021's rule against imports into a dataset holds.

## A Photo's title

Give a Photo a title or a description, with or without tagging.

## Download every Volume of a Book at once

Offline download takes one Volume at a time. The Settings list could take "Download every Volume of this Book", or a whole parish.

## A Places list with rename

Villages and farms are written in old and new spellings (e.g. "Wiikari" and "Viikari"), and the app cannot rename a place. The AI assistant would then get it as one more operation. Spellings only: saying two houses are one is a research conclusion, never a rename (ADR-0024).

## Shorten MyHeritage transcriptions

A MyHeritage Transcription carries the whole household table, not just the entry the Citation is for. May fold into the Entries (ADR-0026).

## UI tuning round

One round of UI tuning once the big tickets are done. Noted so far: the Scan viewer's bottom bar holds too much, and the church-book search and parish layout is messy.

## A kind changed in the Entry pane keeps its dates under other labels

An Entry's two dates are stored as `date` and `lifeDate` whatever its kind. So a baptism changed to a burial shows its Born as Died and its Baptised as Buried, and offers _Add fact: Death_ ticked. Clearing them on a kind change would lose dates typed right when the kind was chosen wrongly; undecided.
