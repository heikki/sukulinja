# Tree

The people of a dataset and the families that join them. The person works on the tree in the app (ADR-0021). The menu of a card adds, links, changes and deletes people, and takes them out of a family. The picker of the Scan viewer and of the Photo viewer adds a new relative.

## Language

**Person**:
One `INDI` record. It has these parts:

- a name: given names and a surname, one name for now;
- a sex: `M`, `F`, `X` or `U`, as GEDCOM 7 defines them;
- a `UID` that identifies the person across files (ADR-0013);
- an xref, which the app makes when no import gave one.

Each person has a place in the **Tree**. The first person of a new dataset is the only exception.
_Avoid_: individual, member, entry (an Entry is in a church book).

**Family**:
One `FAM` record: up to two parents and the children in it. The first parent is the husband and the second parent is the wife, as the person entered them. Their sex does not change this, and GEDCOM 7 allows two parents of the same sex. The app deletes a family with no people in it. A family with one person stays.
_Avoid_: household (the list of the family of a person in the person panel), marriage (a **Fact** of a family).

**Relative**:
A person that the app puts in place as the father, mother, spouse, child or sibling of a person. The card menu and the picker use these words.

- A parent goes into the family where the person is a child.
- A spouse starts a new family with the person. Or the spouse takes the free parent place in a family where the person is the only parent. Then the children of that family are their children too. The app does this when the person is the only parent of one family with children.
- A child goes into one of the families of the person.
- A sibling goes into the family of the parents of the person.

A relative is a new person, or a person in the tree that the app **links** there.
_Avoid_: kin, connection.

**Link**:
A person in the tree that the app puts in place as a relative of a person, instead of a new person. _Is it one of these?_ offers a link when the typed name is similar to the name of a person.
_Avoid_: merge (a later feature merges two people that are one person).

**Unlink**:
The app takes a person out of a family, as a child or as a parent. The person stays in the tree. The card menu has _Remove as child of …_ and _Remove as spouse of …_.
_Avoid_: detach, remove (alone, because the app **deletes** a removed person).

**Move**:
The app takes a person out of a family and puts the person in another family in one step. A child goes to other parents, or a parent goes to another spouse. The card menu has _Move to other parents…_ and _Move to another spouse…_. Use it for a child with links to the wrong parents. The app judges the move as a whole. So a move to people in the tree does not **Cut** the tree between the two steps.
_Avoid_: relink, reparent.

**Cut**:
A deletion or an **Unlink** cuts the tree when it disconnects a person from the people they had a connection to through families. Then the tree is in two parts. The menu does not show a step that cuts, and it does not tell why. The server refuses such a step. To delete people, start from the outside and go in. A part that had no connection before does not count.
_Avoid_: orphan, disconnect.

**Nearest relative**:
The person that the chart moves to when the app deletes the person in the middle of the chart. This is a parent, then a spouse, then a child. The app cannot delete the last person in a dataset.

**Child order**:
The children of a family in the order of their birth. The app uses the birth date, or the baptism date when there is no birth date. Without dates, it uses the order of addition. Only an added child or a child with a changed date moves. So an imported order stays.
_Avoid_: sort order (the column that keeps the order).

**Note**:
A free text of a person or of one of their **Facts**, as a GEDCOM `NOTE`. A note from MyHeritage is HTML. The person panel shows its bold text, lists and links, and the app edits it as plain text. A note can point to a shared note (`SNOTE`). An edit of it changes the text for each record that points there.
_Avoid_: comment, remark, memo.

**New dataset**:
A dataset that starts from its first person, not from an import. The chart starts from this person. Each person after the first is a **Relative**.

**Sync**:
The app makes this dataset the same as another dataset, one way (ADR-0043). The other dataset is the model. The sync adds, changes and deletes people, names, Facts and places in families here. It finds the **Twin** of each person there.
_Avoid_: merge, import (an import makes a new dataset).

**Twin**:
The same person or family in another dataset. A twin has the same `UID`. A person added by hand in both datasets becomes a twin by name, birth year and family, and then takes the `UID` from there.
_Avoid_: duplicate, copy.
