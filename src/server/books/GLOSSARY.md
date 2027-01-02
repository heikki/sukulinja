# Books

The church books that the Citations point into. Astia (the National Archives) holds each book as a **Volume** of scanned **Images**. This context finds the Volumes of a **Parish**, keeps their Images on this computer (**Storage**), and keeps the facts about each Volume (**Volume facts**). For a Volume that Astia has not digitized, the Images can come from **SSHY**. The Citations context links its references into these Volumes.

## Language

**Book**:
The kind of referenced church book, with the years that it covers. The kinds are rippikirja (communion book), lastenkirja (children book), kastetut (baptisms), vihityt (marriages) and haudatut (burials). The app uses their Astia series names: Pää- ja rippikirjat, Lastenkirjat, Syntyneiden ja kastettujen luettelot, Vihittyjen luettelot, Kuolleiden ja haudattujen luettelot. A Book can go across many **Volumes**, or share one Volume.

**Volume**:
One book in Astia, with its Astia id and label (for example, "I Aa:5 Pää- ja rippikirjat (1790-1796)"). A link points into a Volume.
_Avoid_: film (that is the MyHeritage side), archive (the fonds of the parish that holds the Volumes).

**SSHY**:
Suomen Sukuhistoriallinen Yhdistys, a society whose member site has photographs of church books. It gives the Images of a Volume that Astia lists but has not digitized (ADR-0051). A book there with an archival code that Astia does not list is a Volume too. The person turns it on in Settings and signs in. The login stays when the person turns it off. The app finds the books of the Volume there by the archival code, or by the kind and the years when a code is missing, and many books at SSHY can make one Volume. A book that can hold more than one Volume is a Volume of its own. Each book there is in one Volume only. After a person opens that Volume, the book stays in it. A Volume has its Images from one source only. When Astia digitizes the Volume later, the app says so, and the Images stay. The app gets only the Images that a person opens, so such a Volume has no download.
_Avoid_: member site, second archive.

**Part**:
One of the Volumes of a Book that has many Volumes, usually one for each village (I, II …). The app tells them apart by the villages in their labels or in their pages, or by the range of page numbers in each one.

**Register**:
One series of entries of one kind in a Volume, in date order. It holds baptisms, or marriages (with the heading _Copulati_ or _Vihityt_). A Volume with a label for one kind can hold another kind before or after it. For example, its marriages can come before its baptisms.
_Avoid_: book (the kind that a reference cites; a Volume can hold more than one register of it).

**Image**:
One scan in a Volume. The numbers start from 1, in the order of Astia. A **Link** opens an Image.
_Avoid_: page (the number written on the scan), frame (the numbers of MyHeritage).

**Page number**:
The number written in the book. Rippikirjat usually number spreads (one number for each Image). Lastenkirjat number pages (two for each Image). A Volume can start its numbers again in the middle, for the parts of one book. So one number can be on Images that are far apart. Each stretch is a **Page run**.

**Page run**:
A stretch of a Volume where the Page numbers go up with the Images. A new run starts where the numbers of its Page pins go back. Most Volumes have one run. The app counts a page within each run that its pins reach. The Record pins around the record choose among them. Two Page pins for one page clash only when they are near each other, not across runs.

**Retake**:
A second photograph of the same page in one Volume, on the next Image.

**Re-scan**:
Astia replaces the Images of a Volume with a new filming of the book. For example, Mikkeli I Ab:9 had 455 greyscale Images, and then 434 colour Images. The file id of each Image changes, and an Image number can hold another page. Astia gives no notice. It answers an old file id with a placeholder. The Scan viewer then tells what the switch to the new filming leaves out. It switches when the person tells it to.
_Avoid_: rescan, refilming (as names).

**Doubled volume**:
A Volume whose Images hold the book two times, as if someone filmed it two times. The Image numbers of the two copies drift apart. Astia lists them as one Volume. Hirvensalmi I Aa:8 is an example: pages 300–598 are on Images 1–299, and again on Images 300–574. A Page survey finds each copy as a Page run. An estimate uses the first copy, unless the Record pins around the record show the other. Page pins point into the copy that the indexers used for the references.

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

Each row shows the series and years of the Volume and the number of Citations of the dataset that link into it. Under _All trees_, the number counts the Citations of all datasets. The row also shows its page numbers and how much of it is downloaded. It has the mark SSHY when the Images come from there. A right-click on the row opens the menu of its page numbers (see **Pages checked**).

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

**Volume facts**:
What the app keeps of a Volume for all datasets. These are its **Page pins**, their mark (**Pages checked**, or none on the Volume), and the Record ranges and villages found on its film. The app saves them in the data folder. While an **Offload folder** is set, it also copies them next to the Images there. The app refuses each change to the Page pins on a filming that Astia replaced (a **Re-scan** with no switch yet). It also refuses them while they have a mark. The person can set or remove a mark at any time.
_Avoid_: pins file, scan facts.

**Page pin**:
A Page number that is known to be on an Image. The app counts the Images for other pages of the Volume from the nearest Page pins. So one Page pin helps each reference in the Volume. The index of a book at **SSHY** gives Page pins too. Where a source read a page number incorrectly, the Page pin gives the number as the reference gives it, and notes what is written.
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
