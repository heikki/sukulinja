# A sync makes a dataset the same as another dataset

Heikki keeps more than one dataset of the same family. He adds people and corrects dates in one dataset, and he wants the other dataset to get those changes. Before this decision, the assistant could only bring missing people (`missing_people`, `add_relative`). It proposed them in parts and asked after each part. It did not see a changed date or name of a person in both datasets. A person that it brought got a new UID, so the next round showed that person as missing again.

Heikki decided (2026-12-06):

- **A sync is one way, and the other dataset is the model.** After a sync, this dataset has the people, names, sexes, Facts and places in families of the other dataset. The sync also deletes what the other dataset does not have: Facts, people and places in families. A difference made only here goes too. The other dataset does not change.
- **The sync runs to the end without questions.** It is one operation (`syncFrom`). The assistant proposes it as one item (`sync_from_dataset`), and the label tells the counts of the changes. The app makes a backup of the database first.
- **The sync goes through the rules of the app.** It uses the same deletion, unlink and move as the card menu. So it does not cut the tree (ADR-0021). A refused step waits until the steps around it go. The sync repeats its passes until a pass changes nothing. The report tells each step that stays refused.
- **Twins are found by UID first.** Two datasets from one export or one GEDZIP have the same UID for each person and family (ADR-0013). A person added by hand in both datasets has a different UID in each. The sync pairs such a person inside a twin family, by the first given name, the surname and the birth year (2 years at most apart). It pairs only when exactly one person fits. The paired person and family take the UID from there. A person that the sync brings keeps the UID from there. So the next sync finds each twin by UID.
- **A Fact pairs by its tag**, then by the same fields, the same date or the same place. The one Fact left of a tag on each side also pairs. The sync copies the stored fields as they are.
- **Each change is a Change here**, as the same change by hand is.

## Considered options

- **Bring only what changed there since the last sync, from the Changes of the other dataset.** Rejected: a person can clear the Changes, and older differences (for example the places of the import) have no Change.
- **The newer CHAN wins.** Rejected: an import sets the CHAN of each record, so the CHAN does not tell who changed what.
- **Bring only additions and edits, and delete nothing.** Rejected by Heikki: he wants the deletions too.
- **Let the assistant compare and propose each change.** Rejected: it costs tokens, it stops after each part, and it does not see the people who may be living.

## Consequences

- A Citation on a deleted Fact moves to its person, as a delete by hand does.
- The people part also makes the notes of twin people, twin families and paired Facts the same as there. A note is the same note when it has the same text. A note change has no Change yet. It gets one when the app has a Change for a note.
- The sync has three parts: `people` (people, names, Facts and places in families), `sources` (sources, Entries, the Citations of people and the Facts that they support) and `photos` (Photos and the Tags and other links of people on them). The caller chooses the parts, and the assistant proposes each part as its own item.
- A source is the same source when it has the same title. An Entry is the same Entry when it has the same Box on the same Image. A Citation is the same Citation when it cites the same thing in the same words. A Citation of the same source, Entry, page and Event takes the words from there and keeps its notes. Each twin gets one Change that counts their new, changed and removed Citations. A change of support goes through the rules of the app, with its own Change. A source or an Entry that no Citation uses and that is not there goes. The sync does not bring the notes of a source or a Citation, or the Citations of a family or a name, and an edit of a source or an Entry has no Change.
- A Photo is the same Photo in both datasets when it has the same file, because the content of a file gives its name. The sync copies the missing files first. A Photo here that is not there goes, but its file stays, because the backup holds only the database. The sync does not bring the links of a family, a Fact or a Citation to a Photo. A Tag change is a Change as by hand. A link without a Box comes from an import and has no Change.
- A person there with no connection to a twin does not come. The report counts such people.
- A person who is a child in two families there stays in the family that they have here.
