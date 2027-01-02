# Photos

The pictures of a dataset and the people in them. The app handles them almost as it handles Citations. A person lists them, and they have their own viewer next to the **Scan viewer**. The two viewers share parts (`box-stage/`).

## Language

**Photo**:
One picture in the dataset. An import brings it, or the person adds it from disk in the **Photos** view. A Photo has its file in the media folder of the dataset. It has links to people, families, events or citations. A link to a person can have a Box. Only pictures are Photos. A PDF that an import keeps is not a Photo.
_Avoid_: image (an **Image** is the Astia scan of a church-book page), media (this word also covers files that are not pictures), avatar (the portrait that the chart draws from a Photo).

**Box**:
The same term as on an Image. A Box is a rectangle in whole pixels of the full-size picture, as the GEDCOM `CROP` holds it. On a Photo, the Box shows where a person is. It is always the Box of the **Tag** of that person.

**Tag**:
A person in a Photo, with a **Box**. A Tag tells who and where, as a Citation does on an Image. The person makes, moves and removes Tags in the Photo viewer (ADR-0017). Each Box is a Tag: an import makes one Tag from each `CROP` of a person (ADR-0020). A Tag of a **related person** gives their link the Box. A removed Tag also removes each other link of the person, so the person leaves the Photo.

**Related person**:
A person with a link to a Photo and no **Box** (ADR-0046). For example, the Photo shows their funeral, and they are not in it. The person adds one with _Add related person…_ in the Photo viewer, and removes one with _Remove from photo_ on their row. An import also makes one from an `OBJE` of a person with no `CROP`. People here lists them under their own heading.
_Avoid_: linked person (a Tag is a link too), untagged person.

**Portrait**:
The Photo of a person that the chart and the person panel show, cropped to the Box of the person. It is the first Photo of the person in link order. A Photo of a **related person** counts only when no one has a Tag on it (ADR-0046). _Use as portrait_ on the Box in the Photo viewer makes that Photo the portrait. It puts the Tag first.
_Avoid_: profile picture, avatar.

**Origin**:
The source that a Photo came from, for example the photo album of an uncle (ADR-0044). The Photo cites the source, and a source is an Origin when a Photo cites it. A Photo has one Origin at most. The person types its title in _Details…_ of one Photo, or in _Origin…_ of the chosen Photos in the **Photos** view.
_Avoid_: album, folder (only as words that Heikki uses for it).

**Title** and **description**:
The texts of a Photo itself, with or without Tags (ADR-0045). The title is one line, for example "Hilman 50v syntymäpäivä". The description is free text. The person changes both in _Details…_ of the Photo viewer or of the **Photos** view.
_Avoid_: caption, note (a note is on a person or a Fact).

**Date** and **place** of a Photo:
When and where the picture was taken (ADR-0047). The date is a GEDCOM date, as on a Fact, so it can be an estimate or a range. The place is one line of text. The person changes both in _Details…_.
_Avoid_: year (a date can be more or less than a year).

**Details**:
The title, the description, the date, the place and the Origin of one Photo. The form _Details…_ changes them all. The form also shows the size of the picture in pixels and the size of its file. It cannot change them.

**New version**:
Another file of the same picture, for example a scan with a higher resolution or a retouched copy (ADR-0048). _Replace with new version…_ in the Photo viewer gives the Photo the new file. A drop of a picture on the Photo viewer, or on a thumbnail in the **Photos** view, does the same. The Photo keeps its **Details**, links and place on the **Timeline**. The app finds the **Fit** and moves each **Box** with it.
_Avoid_: update, revision.

**Fit**:
How the old file of a Photo lies on its **New version**: a quarter turn, a scale and an offset. The score of the fit tells if the app is sure. When it is not sure, the Photo viewer shows the moved Boxes on the new version and asks before the replace.
_Avoid_: alignment, registration (only as words for the method).

**Timeline**:
The one order of each Photo of the dataset (ADR-0047). A dated Photo is always at a place that its date allows. A Photo with no date can be at any place. A drag moves a Photo on the Timeline. A new Photo goes last.
_Avoid_: sort order (a link also has one), chronology.

**Photo viewer**:
The place where the person looks at a Photo.

- It opens from _Photos_ in the person panel, or from the **Photos** view with no person.
- It pans and zooms the Photo as the Scan viewer pans and zooms a scan.
- It shows the Boxes of the people over the Photo, and lists those people next to it. The **related people** follow under their own heading. Each item in the list opens its person.
- A right-click tags a person, adds a **related person**, edits a Box, deletes a Tag or uses it as the **Portrait** of the person. A right-click can also change the **Details** of the Photo, or delete the Photo with all its links and its file.
- It shows the **Details** of the Photo under the people.
- ←/→ go through the Photos that it opened among. A change, such as a removed Tag or a new Origin, can take the Photo out of them. Then the Photo stays at its position until the next step.

It belongs to the Selected person, as the Scan viewer does. Only one of the two viewers is open at a time.
_Avoid_: Photoweaver (only as the nickname that Heikki uses).

**Photos**:
The view of each Photo of the dataset. It is a tab of the corner lists, next to **Church books**. It shows thumbnails, each with the number of people that have a link or a Tag on it. A hover shows the **Title**, the date and the place of the Photo. The Photos are in the order of the **Timeline**, and a drag moves one. A click on a thumbnail opens the Photo in the Photo viewer. Its bar filters the Photos by **Origin**, or shows those with no people. _Add photos…_ adds pictures from disk, with one Origin for all of them. The form suggests the last Origin. A drop of pictures on the app, at any place but the Photo viewer, opens the view and does the same. While the view is open, only the view takes a drop. After the add, the first new Photo shows in the Photo viewer. When the person has an unsaved change there or in the Scan viewer, that change stays in view, and the new Photos are only in the list. They have no links until the person tags someone in them. A right-click on a Photo opens its menu, with _Details…_. _Choose_ in its foot starts the Choose mode, where a click or a drag chooses Photos. Then the menu of a chosen Photo is for all the chosen Photos, with _Origin…_.
_Avoid_: gallery, media.
