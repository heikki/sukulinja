# SSHY gives the Images that Astia does not have

Astia lists every Volume of a **Parish**, but it has not digitized all of them. The society SSHY (Suomen Sukuhistoriallinen Yhdistys) photographed many of the same books for its members. A person who is a member could read those books only in a browser, and could not cite them on an Image.

Decision: Astia stays the catalogue, and SSHY gives the Images of a Volume that Astia lists but has not digitized (Heikki, 2026-12-31).

- **The person turns it on first.** SSHY has a switch in Settings, as the Assistant has, and it is off at first. When it is on, the person gives the username and the password of a member. The login stays when the person turns SSHY off, and then the app asks SSHY for nothing. The app tries them at SSHY, and keeps them in the credential store of the system. It sends them only to the site of SSHY.
- **The archival code matches the books.** A book at SSHY is the same Volume when its code is the same, in the archive of the same parish. Many books have no code. Then a book of the same kind with the same years is the Volume, but only when no other book and no other Volume fits (Heikki, 2027-01-01). Against the codes of 13 parishes, this rule gave no wrong book. Astia can divide the same years into parts by village, and SSHY does not tell the part of a book. Then the book is a Volume of its own, with its film in the label, and the parts stay without Images (Heikki, 2027-01-01). Before that, each part had the whole book, and a part showed the villages of another part. This does not apply when Astia has Images of a part. Many books at SSHY can make one Volume. Then their Images follow one another. The Volume keeps its Astia id, so Citations, Page pins and Storage work as before.
- **A book that Astia does not list is a Volume of its own** (Heikki, 2027-01-01). The catalogue of an archive in Astia can end in 1909, while SSHY has the later books. Such a Volume has the id `sshy-<book>`, and its source names SSHY as the publisher. Its archival code must be one that no Volume of the archive has. A book without a code can be a Volume of Astia, so the app leaves it out. The link of a used Volume keeps its archive, so the Volume stays in the list while SSHY does not answer. When Astia lists and digitizes a Volume with the same code later, the app tells it, as for the others.
- **One Volume has one source.** The first use of the Volume keeps its books at SSHY in the data folder (`sshy.local.json`). A later change at SSHY or in Astia never moves an Image number. It also never puts a kept book into a second Volume (Heikki, 2027-01-02). For example, Astia can list another part of the same years later. Then the book stays in the Volume that has the Citations, although it can hold the other part too.
- **The app tells when Astia digitizes the Volume.** It asks Astia when the person opens the Volume, and once a week for the others. The Volumes view and the Scan viewer show it. The app does not switch the Images.
- **The app gets only the Images that a person opens.** SSHY gives its photographs to its members, not to copy as a whole. So there is no download of the Volume, and no Image of a neighbour comes in advance. The app makes the thumbnails from the Images that it has.
- **Images from SSHY do not go to a model.** Vision Match refuses such a Volume.
- **A Citation names SSHY.** The viewer, the Sources and the export show SSHY, with the address of the Image there. The export gives the page of the Image, not its JPEG, because only a member can open it.

The index of a book at SSHY tells the page numbers of each Image. The first use of the Volume makes **Page pins** from it.

## Considered options

- **SSHY as a second catalogue**, with every book there as a Volume of its own. Rejected: the same book would be two Volumes, and its Citations would not meet when Astia digitizes it.
- **A switch to the Images of Astia without a question.** Rejected: the two photographed the book separately, so the Image numbers and the Boxes do not match.
- **A separate folder for the Images of SSHY.** Rejected: the file id tells the source (`sshy-<book>-<image>`), and one folder for each Volume keeps Storage and the **Offload folder** as they are.

## Consequences

- `books/sshy` gives the rest of the app an `Astia` that has these Volumes too. Only the code that shows or writes the site asks which one it is.
- Without the login, or while SSHY is off, the Images on disk still show, and the Citations stay. A new Image needs the login.
- Parts of one book (I, II, III) with no codes have no match, because nothing tells which part is which. The person cannot match one by hand yet.
- A book needs an index at SSHY. The app does not open a Volume when it cannot read the index of one of its books.
- When SSHY does not answer, the lists of Astia come without it, and the app asks again after a minute.
