# A Volume is located after a page survey

The app ships nothing (ADR-0031). So it counts the estimates of a Volume without pins from its first Image. They often land several Images wrong, farther than the three Images in each direction that Vision Match looks at (ADR-0029). Heikki (2026-11-15) wanted the vision model to read page numbers, and wanted to work through the references one book at a time. First download the Volume, then locate its references, with the page numbering read first.

- **_Locate estimates in this Volume_** is in the menu of the Scan viewer next to _Locate estimates on this Image_, while the Assistant is on.
  - It first runs a **Page survey** of the Volume, if none of its Images has its pages read or set yet. Amended 2026-11-16 (Heikki): if some have, it counts from them, and the person asks for a survey separately.
  - It loads the citations of the Volume again, so its estimates count from what the survey read.
  - Then it locates the estimates of each Image in turn, as _on this Image_ does. It asks one question for the Image, and for its neighbours while it has not found some.
  - Amended 2026-11-17: the server runs these steps as one operation, and tells the Scan viewer about each step. So the survey that moves the estimates and the search at their new position are in one place, and one test covers them.
  - One summary tells how many it found in the Volume, and on how many Images the survey read Page numbers. It lists those that it did not find, with the reason, by the Image where each one has its estimate. Each item opens its reference (2026-11-16). _Undo all_ takes back each Match, as before.
  - The app does not run a survey at download or import. It runs one only when the person asks. So the app uses a model only for a Volume that someone works through.
- **A Page survey** reads the Page numbers on Images across the Volume.
  - It starts at 5% into the Volume and stops at 95%, past covers and front matter. It reads Images at most 20 apart.
  - Then it reads the Image halfway between two readings that do not agree exactly with the pace of the book. The pace is one number for each Image for spreads, two for pages. It continues until each two adjacent readings agree or have no Image between them, or until it has made 50 readings.
  - "Exactly" (amended 2026-11-16): a slack of two pages left estimates one Image wrong where a leaf was missing or inserted. The first try of Heikki missed an entry in this way. One leaf costs a few readings to find.
  - Where the numbering starts again (a Page run, ADR-0031), the survey finds the place.
  - It skips an unreadable Image and reads one next to it.
  - It always surveys the full Volume (Heikki, 2026-11-16). But it looks first where a page that the estimates of the dataset cite could be. So a survey that runs out of readings is short where no page is cited.
  - It reads four Images at a time.
- **A second numbering on the Images.** Amended 2026-11-16: a book on printed forms has its form numbers in one corner and its page numbers by hand in the other. The model read both or either.
  - The survey tells them apart by their line. Of the numbers of each Image, it takes those whose pace and offset most of the near readings share.
  - A reading that agrees with neither neighbour, where the neighbours agree across it, is a misreading. The survey leaves it out.
  - At first, the reader gave each number with a flag for handwriting, and the survey took the handwritten numbers where there were some. When told only to leave out the printed numbers, Haiku still read them on most Images of such a book. When asked for the kind of each number, it still mostly gave the printed numbers, because the handwritten numbers were too small in the scaled spread.
  - So the reader gets only the top left corner of the spread, sharp: the top quarter of its height, 40% of its width. It gets a short question (Heikki, 2026-11-16). A spread with one number has it there, and the number of the left page gives the full book. When asked about both top corners, also each one separately, the model still took the bold printed number.
  - The survey tells a book that numbers pages from one that numbers spreads by the step of the readings: 2 for each Image, or 1. It gives each Image of a book with page numbers its correct page too.
- **A tighter corner.** On 2026-11-16, a test of each Image against 61 known page numbers in two books on printed forms showed a problem. That corner still held the entry numbers and column headings of the form, and Haiku often answered with them.
  - So the corner is tighter (12% of the height, 20% of the width), and enlarged to the size that the models take. The model reads the number digit by digit.
  - That read 28–29 of 37 and 18–19 of 24 exactly, up from 13 and 17. The handwriting flag went, because the corner holds no printed number to tell apart.
  - Most misses are one digit wrong, and fall off the line. The survey pins no reading that no neighbour agrees with.
- **Repairs of digits.** Eight more books were tested on 2026-11-16. An ornate hand caused many misreadings.
  - The model can read a four-digit number without its leading digits, for example 127 where the near readings give 1127. The survey puts the digits back. Such misses came in runs that agreed with each other. The survey took them for a new start of the numbering.
  - The survey also repairs any digit except the last that is wrong (915 for 215), or read two times (2446 for 246).
  - It repairs only towards a line that at least three of the near readings share, and that more readings share than the reading itself. Once, a lone pair with the same misreading pulled correct readings to it.
  - The survey does not repair a wrong last digit, because a missing or inserted leaf reads the same.
  - Where the corner holds no number, the survey asks about the top of the left page. Some books write "Pagina 12" in its middle.
- **The app saves what the survey reads as Page pins** from the vision model, in the pins of the data folder, for all datasets. A hand pin has priority over such a pin, as for any vision pin. The app keeps readings in the cache with the others (`.vision-readings`). So a survey that runs again asks only what it has not read.
- **_Survey page numbers_** (2026-11-16, Heikki, to try the survey alone) runs only the survey of the shown Volume, from the same menu. It tells on how many Images it read Page numbers, and if they all agree.
  - It reads each Image again each time, and ignores the kept readings.
  - Its Page pins replace the earlier vision pins of the Volume (2026-11-16, Heikki). They also replace hand pins (amended 2026-11-16, Heikki: a new survey starts the numbering again).
  - Before that, the Scan viewer says how many pages set by hand it removes, and waits for the person to continue.
- The survey is with the Reader, in `myheritage/vision/survey.ts`. The Volume facts of the data folder save it (`citations/volume-facts/`, amended 2026-11-24). A download stays only an Astia download.

## Considered options

- **A survey at import.** Rejected: an import does not reach Astia, and it works without a key. It would also read Volumes that nobody opens.
- **An automatic survey when each download finishes.** Rejected for now (Heikki chose to ask): it uses a model without a request.
- **Read the page number on each Image that Vision Match asks about instead.** This leaves the numbering of a Volume unknown until each reference has a search. It also costs one reading for each search, not a few for each Volume.

## Amendments

Amended 2026-11-16: the Scan viewer shows the pages that the Page pins of the Volume put on the shown Image, next to the Image number, as the estimates count them. The number is plain where a pin is on that Image. Its tooltip says if the vision model read it or a person pinned it by hand. It has "≈" where the app counts it from the pins around it. A walk through a Volume then shows where the readings of a survey, or the count between them, are wrong. Heikki asked for this to check surveys.

Amended 2026-11-16 (Heikki): the page is a transparent bubble over the top left corner of the scan. It depends on a Page numbers switch in Settings, not on the Assistant. Without pins, it shows the numbering of the book, as the estimates count it.

- A click takes the page written there, or the two pages of a spread ("4-5"). The app saves it as a hand Page pin. It has priority over the pin of the vision model, and a survey keeps it.
- An empty value sets the Image to have no page number (amended 2026-11-16, Heikki: a cover, or an empty or inserted leaf). The app counts the pages of the Volume as if nobody filmed that Image.
- A page set in this way replaces only a pin on that Image, not the same page on another near Image (amended 2026-11-16, Heikki: a book can have a page two times, filmed two times or numbered so).
- A × next to a hand pin removes it. Amended 2026-11-16 (Heikki): a × also shows next to a pin that the vision model read. Then the app counts the Image from the pins around it. A later survey can read it again.

So a user without the vision model can place the estimates of a Volume by hand, one Image at a time. The app counts the Images around from it.

Amended 2026-11-16 (Heikki): an Image set to have no page shows "skipped" in the bubble. This also serves a page filmed two times. Where the bubble shows, the menu of the Scan viewer offers _Clear page numbers_ while any Image of the Volume has its pages read or set. It says on how many. When the person continues, it removes each Page pin of the filming of the Volume, by hand and by the vision model. So the app counts the pages again from the numbering of the book.

Amended 2026-11-24. Heikki: a long run of leaves without page numbers needed a mark on each, over 100 in one Volume.

- Two Images set to have no page, with no other Page pin between them, also skip each Image between. So the person sets a run at its two ends.
- The app reads the rule from the pins at each count. Heikki chose this over a save of the run at the time it is set, because it is more logical. When the person removes a page between two skips, the skips join. The bubble shows this immediately.
- At the ends of a run, the bubble shows "skipped · images 12–40", and a × removes that end. Between them, it shows "≈ skipped · images 12–40". It says "images" so that the numbers do not look like pages.
- A page set in a run splits it. The Images on each side stay skipped.
- The app does not save the page of the vision model in a run skipped by hand, because a hand skip on an Image has priority over it.
- To set a lone empty leaf after another skip, the person first sets a page between them.
- A one-time migration, by hand, with the app closed, changed the pins saved before (`scripts/join-skips.ts`, removed after it ran). Heikki chose a script over a migration in the app at read time.
  - For each run of skipped Images that a numbered pin separates from any other skip, the script kept the pins at its two ends.
  - It kept each other skip as `alone`, which skips only its own Image.
  - So each Volume skips just what it skipped before.
- As in the count, only the pins of the shown filming tell skips apart. The app knows the filming from the cached Astia lists of the data folder. A pin of an earlier filming stays as it was, a skip `alone`.
