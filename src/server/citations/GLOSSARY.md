# Citations

The **Citations** of a person, as the panel lists them, and the links from each **Church-book reference** among them to the Astia scan of its page. Astia (the National Archives) holds the books as **Volumes**. The references of today come through MyHeritage, which shows the **Films** of FamilySearch of the same books. The two number their images differently.

## Language

**Citation**:
A reference in the tree to the origin of something, from any source.

- A Citation of a person (or of a family) says that they are in that source.
- A church-book Citation says which **Event** its **Entry** records, and the **Role** of the person in it.

A Citation can **Support** Facts. No Citation is on a Fact itself. An import gives the citation of a Fact to the owner of the Fact, and the citation supports the Fact (ADR-0022).

**Support**:
A Citation backs one of the Facts of its person, or of the marriages of its person: _this source says so_.

- A Citation of an **Entry** backs only the Facts of its owner. For a baptism, the owner is the child. For a marriage, it is the couple. For a burial or a household line, it is the one person (ADR-0037).
- One Citation can support many Facts. For example, a rippikirja line gives the birth, the residence and the marriage. A Fact can rest on many Citations.
- The **Entry pane** sets the support. It offers to add, support or change the Facts that the dates and place of the Entry record. The person ticks each one or not.
- In the edit of an Entry, the pane lists a Fact that the Entry already supports as ticked (_Source for_). When the person unticks it, the Entry stops its support (ADR-0033).
- A click on a Fact in _Facts_ in the panel opens its first supporting source.
- Each added or removed support is a **Change**.

GEDCOM writes a support as the citation again under the Fact.
_Avoid_: evidence (the Entry is the evidence), link (the place of a church-book Citation in Astia).

**Fact**:
What the tree says about a person or a family. It is an event (birth, baptism, marriage, residence) or an attribute (occupation), with its date and place. It is a conclusion, and Citations **Support** it. _Facts_ shows the Citations under the Fact. An import brought most Facts. The person adds, changes or deletes a Fact in _Facts_ in the panel (ADR-0021). The deletion of a Fact removes its support. Its Citations stay with its person or family.
_Avoid_: event (alone; that is what an Entry records), claim.

**Event**:
What an **Entry** records, as the citation `EVEN` of GEDCOM names it. It is a baptism (`CHR`), a marriage (`MARR`), a burial (`BURI`), or a household in a rippikirja or lastenkirja (`RESI`). The person chooses it in the **Entry pane**, because a Volume can hold many **Registers**. The **Book** of the Entry gives the first guess (ADR-0033). The `EVEN Record` of MyHeritage is not an Event.
_Avoid_: fact (that is the conclusion of the tree).

**Role**:
What a person is in an **Entry**, as the citation `ROLE` of GEDCOM names it. It is the child (`CHIL`), the father (`FATH`), the mother (`MOTH`), a godparent (`GODP`), a spouse (`HUSB`, `WIFE`), or another person (`OTHER`). On an **Index reference**, the suffix tells the role. No suffix is the child, "-F" is the father and "-M" is the mother. The record id of MyHeritage under `ROLE` is not a Role.

**Annotation**:
What the app adds to a Citation. This is its Conversion or Match, the page that an older Conversion on an Image moved aside, and whether the app made the Citation. The GEDZIP export carries it.
_Avoid_: note (a GEDCOM NOTE is the text of the source), extras, link columns.

**Reminder**:
Something to come back to. It is on a person, on an **Image** (possibly about a person too), or on nothing. It stays open until the person marks it done.

- Reminders are only in their list. The list writes, edits and completes them, and links to what each one is on.
- The menu of a card starts a new Reminder on its person.
- The menu of the Scan viewer starts one on its Image, about the Selected person.
- The list itself starts one on nothing.
- Only the app keeps Reminders. No export writes them.
- A Reminder on an Image applies to one filming. After a **Re-scan**, it is stale. The list shows it, but it leads nowhere.

_Avoid_: note (a GEDCOM NOTE), annotation (the additions of the app to a Citation), to-do.

**Change**:
One action in the app that changed the dataset. These actions are Changes:

- a **Conversion**, or a confirmed **Match**;
- the **Discard** of a Conversion;
- a Citation made in the Scan viewer, or any deleted Citation;
- a moved Box or a new Transcription of an **Entry** (one Change on each of its Citations);
- a changed Role;
- a Tag that the person made, moved or removed;
- an added, changed or deleted **Fact**;
- an added or removed **Support** of a Fact by a Citation;
- a person added, linked, unlinked, moved, renamed or deleted (Tree);
- a dataset started with its first person;
- an import, or (from before ADR-0021) an import that the person undid;
- a Volume switched to the new filming of a **Re-scan**.

Each Change says what it did and what it was on: a person, a Citation, an Image, the Photo of a Tag with its person, or nothing. When the app deletes a person, the Changes of that person move to nothing, and they name the person. A Change says _via assistant_ when a **Proposal** of an assistant applied it (ADR-0028). _Changes_ lists them, newest first. A click on one goes back to its place. Only the app keeps them. _Clear…_ forgets them all.
_Avoid_: log, history (alone; the Back of the browser is history), edit.

**Church-book reference**:
The parish, **Book**, years and page in the church books that a Citation points to, with the villages and farms that it names. The app reads it from a Citation. Scan linking works on it. A reference that the app reads through MyHeritage also has a **Record number**.
_Avoid_: citation (the larger thing that the app reads it from).

**Index reference**:
A Church-book reference to an entry in the baptism or marriage index of MyHeritage. The volunteers of FamilySearch transcribed the index from the registers.

- It gives the date of the event and the people that the entry names: the child and the parents, or the couple.
- It gives no page and no usable Record number. So the app finds it with a search through the dates of the register.
- The cited person can be any of the named people. For example, a citation of a parent can point to the baptism of a child.
- For a baptism entry, MyHeritage gives each named person a separate address: the number with "-", "-F" or "-M".
- The import cites them all by the bare number. So they are one reference, and they share its Conversion.

_Avoid_: index (alone; an index is also the list of names in a book).

### Church books and scans

**Book**:
The kind of referenced church book, with the years that it covers. The kinds are rippikirja (communion book), lastenkirja (children book), kastetut (baptisms), vihityt (marriages) and haudatut (burials). The app uses their Astia series names: Pää- ja rippikirjat, Lastenkirjat, Syntyneiden ja kastettujen luettelot, Vihittyjen luettelot, Kuolleiden ja haudattujen luettelot. A Book can go across many **Volumes**, or share one Volume.

**Volume**:
One book in Astia, with its Astia id and label (for example, "I Aa:5 Pää- ja rippikirjat (1790-1796)"). A link points into a Volume.
_Avoid_: film (that is the MyHeritage side), archive (the fonds of the parish that holds the Volumes).

**Part**:
One of the Volumes of a Book that has many Volumes, usually one for each village (I, II …). The app tells them apart by the villages in their labels or in their pages, or by the range of page numbers in each one.

**Register**:
One series of entries of one kind in a Volume, in date order. It holds baptisms, or marriages (with the heading _Copulati_ or _Vihityt_). A Volume with a label for one kind can hold another kind before or after it. For example, its marriages can come before its baptisms.
_Avoid_: book (the kind that a reference cites; a Volume can hold more than one register of it).

**Image**:
One scan in a Volume. The numbers start from 1, in the order of Astia. A **Link** opens an Image.
_Avoid_: page (the number written on the scan), frame (the numbers of MyHeritage).

**Entry**:
One record in a church book: a baptism, a marriage, or the line of a person in a household. It is on one **Image**, where its **Box** is.

- It is the evidence for a church-book Citation. It keeps its dates and place as the book writes them, for example the birth and baptism dates of a baptism. The Facts that it supports come from them (ADR-0033).
- The Citations of many people can cite one Entry, each in a **Role**. For example, a baptism names the child, the parents and the godparents.
- The app holds one Entry for its own Citations of an Image. These Citations come from the Scan viewer or from a Conversion. The Entry holds the Box, the Event and the Transcription one time for all the people that cite it (ADR-0026).
- A Church-book reference still holds its own Box until the MyHeritage import is gone.
- The person edits an Entry that the app holds as a whole: its Box, its Transcription, and the Role of each named person. The edit saves all of it or nothing.

_Avoid_: record (the record of MyHeritage of an Entry, with its **Record number**), citation (the reference of one person to it).

**Transcription**:
What an **Entry** says, in writing. Today it is the text of a Citation, as the volunteers of MyHeritage transcribed it, or as a **Conversion** read it into plain lines.
_Avoid_: text (alone), abstract.

**Entry pane**:
The pane next to the scan in the Scan viewer. The person makes, places, confirms and edits an **Entry** there. Its heading is _New entry_, _Place entry_, _Confirm match_ or _Edit entry_. It holds these things:

- the **Event** of the Entry;
- each person that the Entry names, and the **Role** of each;
- the dates and the place of the Entry;
- below them, the lines of the changes that the Entry would make to the tree, each with a tick box.

It is the only place where the person sets **Support** by hand (ADR-0033).
_Avoid_: card (the box of a person in the chart), panel (the person panel in the dock), form (an edit modal).

**Box**:
The place of an entry on its Image. It is a rectangle in whole pixels of the full-size Image, as the GEDCOM `CROP` holds it. The Scan viewer and Vision Match scale it to the Image that they have open. People that cite the same **Entry** share one Box.

**Link**:
The place in Astia that a Church-book reference points to, as far down as its **Precision** goes. The **Certainty** of the Link tells who says so. A Split reference has one Link for each candidate Volume.
_Avoid_: scan (the Image itself), URL (the web address of the citation).

**Unlinked**:
A Church-book reference with no Link, and the reason. The app cannot read it, or the archive of its parish is not known. No Volume fits its years, or its Volume is not digitized or has no Images. Or a request to Astia failed, which is temporary.
_Avoid_: error (most reasons are facts about the books).

**Page number**:
The number written in the book. Rippikirjat usually number spreads (one number for each Image). Lastenkirjat number pages (two for each Image). A Volume can start its numbers again in the middle, for the parts of one book. So one number can be on Images that are far apart. Each stretch is a **Page run**.

**Page survey**:
The vision model reads how a Volume numbers its pages. It reads Images at most 20 apart across the Volume. Then it reads halfway between any two readings that do not agree exactly. It continues until all readings agree (ADR-0032). The app saves what it reads as Page pins. _Locate estimates in this Volume_ runs a survey first.

**Page run**:
A stretch of a Volume where the Page numbers go up with the Images. A new run starts where the numbers of its Page pins go back. Most Volumes have one run. The app counts a page within each run that its pins reach. The Record pins around the record choose among them. Two Page pins for one page clash only when they are near each other, not across runs.

**Retake**:
A second photograph of the same page in one Volume, on the next Image.

**Re-scan**:
Astia replaces the Images of a Volume with a new filming of the book. For example, Mikkeli I Ab:9 had 455 greyscale Images, and then 434 colour Images. The file id of each Image changes, and an Image number can hold another page. Astia gives no notice. It answers an old file id with a placeholder. The Scan viewer then tells what the switch to the new filming leaves out. It switches when the person tells it to.
_Avoid_: rescan, refilming (as names).

**Doubled volume**:
A Volume whose Images hold the book two times, as if someone filmed it two times. The Image numbers of the two copies drift apart. Astia lists them as one Volume. Hirvensalmi I Aa:8 is an example: pages 300–598 are on Images 1–299, and again on Images 300–574. A Page survey finds each copy as a Page run. An estimate uses the first copy, unless the Record pins around the record show the other. Page pins point into the copy that the indexers used for the references.

**Scan viewer**:
The place where the app shows the Image that a Church-book reference links. It opens from the source.

- The person goes through the Volume of the link there, or looks in another Volume through the **Volume picker**.
- An **Unlinked** reference also opens it, on no Volume, if the books of its parish are known. Then the person looks through them for the entry.
- A **Reminder** of an Image, the **Volumes** view or the **Volume picker** opens it on an Image with no source.
- With or without a source, the person can make a new Citation of an entry for someone. Then the viewer uses it as its source.
- Next to the scan are the people whose references link the shown Image.
- At its bottom are the cited Images of the Volume. Each one goes to its Image.
- The menu of the Box of the source can confirm the **Match** of the source.
- A **Box** that the person places there for the entry of the source waits until the app saves it as a **Conversion**.
- A **Discard** removes the Box of the source.

_Avoid_: record viewer (a record belongs to MyHeritage), Astia viewer (the site of Astia).

**Storage**:
The parts of the Astia Volumes that are on this computer, and the steps between them.

- The disk keeps Images for the Scan viewer and Vision Match, up to a size that the install sets (its cap). The cap is from 5 GB up to the free space on the disk. The least recently viewed Images go first.
- It includes the download of a Volume.
- It includes the Images that an **Offloaded** Volume keeps. Nothing drops them, also not _Clear…_.
- It includes the **Offload folder**, while the folder is attached.

Storage tells what it has of each Volume and its next steps: download, bring back, stop, offload, remove. It does not offer a step that the folder would refuse while it is away. The removal of a Volume deletes its Images from disk and from the Offload folder. It never deletes its **Page pins**. Settings and the Volumes view show it as _Storage_.
_Avoid_: Scan cache, image cache, Astia cache (that is the answers of Astia about archives and Volumes).

**Parish**:
A parish whose church books the app finds in Astia. It has an archive ("… seurakunnan arkisto"), which the app shows by the title of the archive. It also has the spellings that references give it, and each spelling links into it. The app keeps parishes for each install in the data folder, so each dataset uses them. An **Unlinked** reference offers to find the archive of its spelling in Astia. The person changes the archive of a spelling in the same way. The **Volume picker** adds a parish with no spelling.
_Avoid_: parish name (a parish has no name of its own).

**Volumes** (the view):
The tab of Volumes in the corner panel. It is one table, grouped by archive, with the archives in alphabetical order.

- With the _This tree_ filter on, it shows the **Book list** of the dataset.
- With the filter off (_All trees_), it also shows the Book lists of all other datasets. It also shows each other Volume with something on this computer: Images in **Storage**, or a download in this run. Such a Volume can be in no **Parish** of the install, known by its id only. So a Volume that another dataset cites stays in the view when nothing of it is left.
- The view offers the filter only when the two lists are different.
- Below the table, a summary of what the view shows is next to the fill of Storage against its cap.

Each row shows the series and years of the Volume and the number of Citations of the dataset that link into it. Under _All trees_, the number counts the Citations of all datasets. The row also shows its page numbers and how much of it is downloaded. A right-click on the row opens the menu of its page numbers (see **Pages checked**).

Each row has the same two buttons.

- The first button moves the Volume. It starts or stops its download. It brings back an Offloaded Volume before the download. Or, when the Volume is fully downloaded and an **Offload folder** is attached, it makes the Volume **Offloaded**. Only one of these applies at a time.
- The trash button removes all of the Volume from this computer, from disk and from the folder. It asks first. When nothing of the Volume is left, and the person added it by hand to the list of this dataset, and the dataset cites it nowhere, the button removes it from that list.
- When the drive of the Offload folder is away, neither button offers what the folder would refuse.

A year filter or a word filter narrows the rows. A click opens the Volume in the Scan viewer with no source. The view marks the Volume that the Scan viewer shows. _Add volumes…_ opens the **Volume picker**. The name is Volumes, not Church books, because the view will also list sources other than church books.
_Avoid_: church books (as the name of the view), archive (the fonds of a parish in Astia), library.

**Book list**:
The Volumes that a dataset works in. These are each Volume that its Citations link into, and the Volumes that the person added by hand from the **Volume picker**, with the archive of each. Only the list of Volumes belongs to the dataset. The parts of a Volume on disk, its download and its Page pins belong to the install, and all datasets share them. The person can remove a Volume that no Citation links into. A cited Volume stays. No export writes the list.
_Avoid_: shelf, bookmarks.

**Volume picker**:
The place where the person finds Volumes to add to the **Book list** or to open. It shows these things:

- the parishes of the dataset, then the other **Parishes** of the install, and a search for another parish in Astia;
- the Volumes that fit the Selected person, and each **Expected entry** of that person with the Volumes that it fits;
- the Volumes of a parish by series, one below another.

The person can remove another parish of the install. _Change Volume…_ in the Scan viewer also opens the picker, on the parish of the shown Volume. Then the Volumes that a Church-book reference fits are at the top. A Volume that the person opens there shows in the viewer. The Link of the source does not change.
_Avoid_: book picker (a Book is a kind of book, not a Volume).

**Expected entry**:
An **Entry** that a kind of **Book** should hold about a person, from the Facts of the person. It covers some years, in the parishes that the places of the person name.

- The baptism is in the kastetut of the birth year.
- The childhood (birth to 15) is in the lastenkirjat.
- The life is in the rippikirjat.
- Each marriage is in the vihityt.
- The burial is in the haudatut.

A life with no death goes to the last year that a Fact gives, and the app says so. The app looks for each Expected entry in the **Parishes** that the places of its own Facts name. Any part of a place counts as a spelling. If none fits, the app looks in the parishes of the other places and sources of the person. A life and a childhood use both, because people moved. The Volumes that an Expected entry fits are the digitized Volumes of its Book that cover its years. The **Volume picker** offers them first for the Selected person. An Expected entry that no Citation of the person records is a gap. A search for it would start there.
_Avoid_: suggestion (that is the offered Volume), gap (an entry not yet found).

**Precision**:
How far down a Link points. It is the **entry** on its Image (the place on the Image, its Box), the **Image**, or only the **Volume**.

**Certainty**:
Who says where a Link points. The most trusted comes first.

- **By hand**: a person, with a **Conversion**, always at the entry (ADR-0040). It is what an **Entry** is, so the app gives it no name. It has no chip in Sources in the person panel. It has no heading in _People here_ in the Scan viewer, where such Entries come first.
- **Match**: the vision model, at the entry. It is a suggestion, and the person confirms or corrects it with a Conversion.
- **Estimate**: a count. The app counts the Image from the nearest Page pins of the Volume. If there are none, it guesses from the usual numbering of the Book. Or the estimate gives only the Volume, chosen by the years of the Book or by a Record range. A count from Page pins is usually correct. A guess is often a few Images wrong.

Not every pair of Certainty and Precision occurs. A person and the vision model save only an entry, and a count never reaches an entry. The app names a Link only by its Certainty, however far down it points: by hand (shown without a name), Match or Estimate. _People here_ uses the plural for its group headings: _Matches_ and _Estimates_. A chip in Sources says _Match_ or _Estimate_.

A Church-book reference can have many candidate Volumes when the app cannot tell its Volume. Such a reference is **Split**.
_Avoid_: method, scan method (these said how the app found a link, not how much to trust it); exact (Precision does that job).

### Pins

**Pin**:
Something that is known to be in a Volume, on a known Image: a page, a record, or one reference. An older hand pin can point to the Volume only.

- Page pins and Record ranges are facts about Volumes. The app saves them in the data folder, and all datasets share them. The app ships none, so an estimate starts from the reference only.
- Record pins and Reference pins are the Conversions and Matches of a dataset. The dataset keeps them in its citations (ADR-0013). The app reads them as pins when it resolves a Link.
- A pin on an Image keeps the file id of the Image, so it applies to one filming. After a **Re-scan**, it is **stale**. The app ignores it and its Box, as if nobody saved it, until someone pins the page or record again.
- Record ranges and villages are not about Images, so they stay.

_Avoid_: correction, anchor (alone), placement.

**Volume facts**:
What the app keeps of a Volume for all datasets. These are its **Page pins**, their mark (**Pages checked**, or none on the Volume), and the Record ranges and villages found on its film. The app saves them in the data folder. While an **Offload folder** is set, it also copies them next to the Images there. The app refuses each change to the Page pins on a filming that Astia replaced (a **Re-scan** with no switch yet). It also refuses them while they have a mark. The person can set or remove a mark at any time.
_Avoid_: pins file, scan facts.

**Page pin**:
A Page number that is known to be on an Image. The app counts the Images for other pages of the Volume from the nearest Page pins. So one Page pin helps each reference in the Volume. Where a source read a page number incorrectly, the Page pin gives the number as the reference gives it, and notes what is written.
_Avoid_: anchor.

**Offload folder**:
An archive of each Image that the app fetches while the folder is attached, in full size and as thumbnails. It is usually on an external drive. The person sets it for the install in Settings, with the folder picker of the app. It uses the same layout as Storage.

- The app removes nothing from it except in two cases. When the person switches a Volume to a **Re-scan** while the folder is attached, the Images of the old filming go. When the person uses the trash button of the row of a Volume, its Images go. The app asks first, and it waits for the folder. The facts of the Volume stay.
- The app copies each Image that it fetches from Astia to the folder too. At start, or when the person sets the folder, the app copies to it what Storage has and the folder does not fully have.
- Next to the Images of each Volume, the folder keeps the facts of the Volume: its **Page pins** and their marks (see **Pages checked**). The app writes them when they change, with a time stamp. So the folder holds each Volume as a whole.
- At start, or when the person sets the folder, the app keeps the later copy of each Volume as a whole. When the copy in the folder is later (for example, from another computer), it replaces the copy on this computer. The app never merges them.
- While the folder is attached, Storage reads any Image that the folder has, and counts it as on disk.
- An offload moves to the folder the Images that a Volume does not keep. If the folder is away, the offload waits. It does not remove what it would move.

Without an Offload folder, an offload removes those Images.

**Offloaded**:
A Volume whose full-size Images are off the disk, except those that the Citations of any dataset link. The app fetches those Images first and never prunes them. The thumbnails stay.

- The offload button of the row makes a Volume Offloaded, when the Volume is fully downloaded and an **Offload folder** is attached. The folder keeps the other Images.
- The app fetches nothing of an Offloaded Volume from Astia. The person can cite entries only on the Images that it keeps, until it is downloaded again. The Scan viewer says so in place of an Image that it does not keep.
- The offload button first tells how much space the offload would free.
- A download brings the Volume back. The app copies its Images from the folder, and the folder keeps them. Like an offload, this waits for the folder. Then the app fetches only the other Images from Astia.

**Pages checked**:
The person marks the Page numbers of a Volume as correct, for all datasets. The person does this from the right-click menu of the row in the **Volumes** tab. The same menu surveys the page numbers, clears them, or marks the Volume as having none. With the "none" mark, a cited page places nothing in the Volume, and its references link only the Volume. Each of the two marks locks the page numbers. Nobody can set them by hand, clear them or survey them until the mark is removed. Vision Match on a Volume with no check asks first, because its estimates count from the page numbers.

**Record pin**:
A record that is known to be on an Image, by the id that the source gives it. Today the id is a MyHeritage **Record number**. It is a Conversion or a Match on an Image, as resolution reads it from the citations of the record in the dataset. It applies to each person who cites the record. It extends the **Record range** of its Volume for that dataset.
_Avoid_: seen record.

**Reference pin**:
One Church-book reference that is known to be in a Volume, and on a known Image when known, by its URL. Resolution reads the reference of each linked citation as a Reference pin. It decides the Volume of that one reference only. It is not a rule for the adjacent references.
_Avoid_: placement.

**Conversion**:
The person says by hand, in the Scan viewer, where the record of a Church-book reference is. This turns the reference into a Citation of its Image. The person places the reference to draw the **Box** of its entry on an Image. The user sees _Place entry_, and in Changes _Placed the entry_. The user never sees "convert".

- All citations of the record convert together. The app finds them by the Record number, or by the URL of the reference when there is no Record number. They become as if the app made them.
- The converted Citation cites the source of the Volume. Its text is the transcription of the record as plain lines. Its page is the address of the Image. Its Entry keeps the page number or the date that the reference gave (ADR-0039).
- A cited page in a Volume that the reference already links also becomes a Page pin.
- The confirmation of a **Match** is also a Conversion, at the Box of the model.
- A Conversion is always at the entry (ADR-0040).
- The app asks where to save it, as for each Citation of an Image (`imageToCite`). It can be the Volume of any parish, not only the Volume of the reference.
- A Citation that the app made is never a Church-book reference.
- A converted Citation is not a **Record pin** (ADR-0039). The person can delete it as any Citation (ADR-0021).

Before ADR-0040, the name was Mark, and a Mark could stop at the Image or at the Volume. The app still reads older Changes and citations with that name.
_Avoid_: Mark (its old name; also, the person marks Page numbers); correction (the replaced link is often not wrong, only less exact); migration (that is the one-time script).

**Discard**:
The person removes the **Box** of a reference by hand in the Scan viewer. It is the Box of a Conversion or of a **Match**. Then the Link goes back to the estimate. The link goes from each citation of the record, and they cite their original page again. Page pins and Record ranges stay. A Discard of a Match only undoes the Match. The app keeps nothing of it and writes no Change. So Vision Match can save it again (ADR-0029).
_Avoid_: clear, delete (only the pins of the Box go).

**Provenance**:
Who saved a Pin: a person by hand (each Conversion) or the vision model. A pin by hand always has priority over a pin of the vision model. Vision pins still count the estimates of other links, and they extend Record ranges. The links that they steer stay Estimates.

### Through MyHeritage

**Film**:
The microfilm of the books by FamilySearch, as MyHeritage shows it. One Film can hold many Volumes. Its order does not have to follow the order of Astia.

**Frame**:
One image on a Film, with the number that MyHeritage gives it. The offset from Frame to Image changes, also within one Film.

**Record number**:
The id of MyHeritage for a record in the collection. The records of each Film make one continuous block in Frame order, and blocks never overlap. So when one record is known to be on a Film, each record with a number near it is there too.

**Record range**:
The range of Record numbers of a Volume. It has priority over the choice of the Volume by years. A Record pin outside the range extends the nearest range to it, unless the range of another Volume is between them.

**Reader**:
The vision model that answers three questions about one Image. It reads the Page numbers on the Image. It reads the earliest and latest entry dates on it. It tells if a named person is written on it. It can answer "Unreadable". A **Vision Match** asks it.

**Vision Match**:
A search of the scans for a Church-book reference with the **Reader**. It saves the **Match** that it confirms. It runs for each estimate on an Image at one time, from the menu of the Scan viewer (ADR-0029). Then the viewer tells what it found and what it saved. The term names the search, never the Match that it saves.

**Confirmation**:
The model finds the name of the person on the Image where a search landed, or on the Images around it. The app saves only a confirmed match.

**Match**:
A link that the vision model wrote into the citations of a record after a Confirmation. It always includes the place of the entry, and the Link that it gives. It is a suggestion, ranked above an estimate. The citations keep their original page. The app does not save a match with no entry. The confirmation of a Match from the menu of its Box in the Scan viewer is a Conversion at its Box.
_Avoid_: Vision Match (that is the search), suggestion (as names).

**Same scan** / **Different photograph**:
These terms tell if the MyHeritage Frame of a record is the same scan that Astia holds, or a different filming of the same page. The same scan has the same framing, shadows and blots. The app matches a different photograph by its content: the page number, or the village, house and household where the book has no page numbers.
_Avoid_: "same page" alone (it does not say which).

## Flagged ambiguities

- An **Entry** is evidence, and a **Fact** is a conclusion. An Entry says what the book says. A Fact says what the tree concludes from Entries. **"Record"** belongs to MyHeritage: it is the record of MyHeritage of an Entry, with a **Record number**.
- An **Event** is what an Entry records. A **Fact** is what the tree says happened. For example, the Citation of a father of the baptism of his child records `CHR`. It supports none of the birth Facts of the father.
- A **Citation** is not a **Church-book reference**. Many Citations are not to church books. The reference is only what the app reads from a Citation.
- An **Annotation** is not a GEDCOM NOTE, but a GEDZIP writes parts of it as NOTEs (an unchecked Match, a link with no file). It is also not a **Box**. Elsewhere, "annotating an Image" means to draw a Box. Here a Box is only one part of an Annotation. It is also not a note in the margins of a church book.
- **"Volume"** is a book of Astia. The MyHeritage equivalent is a **Film**, which can hold many Volumes. **"Image"** is the numbering of Astia. **"Frame"** is the numbering of MyHeritage. **"Page number"** is what is written in the book.
- A **Conversion** places a Church-book reference. A move of the Box of an **Entry** that the app holds is not a Conversion, because no reference is cited.
- **By hand** Links and **Match** Links both come from a **Record pin** or a **Reference pin**. Only the saver is different. A **Page pin** only makes the **Estimates** of its Volume better.
- **Precision** and **Certainty** answer different questions: how far down, and who says so. A Box exists exactly when a Link points at the entry.
- Shipped data and the pins.local.json of the data folder hold only facts about Volumes (Page pins, Record ranges, villages). Conversions and Matches are in the citations of each dataset.
- A **Volume** id and an **Image** number belong to Astia. So a Pin applies only to the scans of Astia, and only to the filming that it was made on. The page or the record that it pins applies in any filming of the book.
