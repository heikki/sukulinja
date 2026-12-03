# A Volume is located after a page survey

Condensed 2026-12-03. The amendments of 2026-11-16 to 2026-11-24 are in the text.

The app ships nothing (ADR-0031). So it counts the estimates of a Volume without pins from its first Image. They often land several Images wrong, farther than the three Images in each direction that Vision Match looks at (ADR-0029). Heikki (2026-11-15) wanted the vision model to read page numbers, and wanted to work through the references one book at a time. First download the Volume, then locate its references, with the page numbering read first.

## Locate estimates in this Volume

- **_Locate estimates in this Volume_** is in the menu of the Scan viewer next to _Locate estimates on this Image_, while the Assistant is on.
- It first runs a **Page survey** of the Volume, if none of its Images has its pages read or set yet. If some have, it counts from them, and the person asks for a survey separately.
- Then it reads the citations of the Volume again, so its estimates count from what the survey read. It locates the estimates of each Image in turn, as _on this Image_ does. It asks one question for the Image, and for its neighbours while it has not found some.
- The server runs these steps as one operation and tells the Scan viewer about each step. So the survey that moves the estimates and the search at their new position are in one place, and one test covers them.
- One summary tells how many it found, and on how many Images the survey read Page numbers. It lists those that it did not find, with the reason, by the Image of each estimate. Each item opens its reference. _Undo all_ takes back each Match.
- The app runs a survey only when the person asks, not at download or import. So it uses a model only for a Volume that someone works through.

## The Page survey

- **Where it reads.** It starts at 5% into the Volume and stops at 95%, past covers and front matter. It reads Images at most 20 apart, four at a time. Then it reads the Image halfway between two readings that do not agree exactly with the pace of the book (one number for each Image for spreads, two for pages). It stops when each two adjacent readings agree or touch, or after 50 readings.
- **Exactly.** A slack of two pages left estimates one Image wrong where a leaf was missing or inserted. One leaf costs a few readings to find.
- **The whole Volume.** It always surveys the full Volume, but it looks first where a cited page could be. So a survey that runs out of readings is short where no page is cited. It skips an unreadable Image and reads one next to it. It finds where the numbering starts again (a Page run, ADR-0031).
- **Pages or spreads.** The step of the readings tells a book that numbers pages (2 for each Image) from one that numbers spreads (1).
- **The corner.** The reader gets only the top left corner of the spread: 12% of its height and 20% of its width, enlarged to the size that the models take. The model reads the number digit by digit. Where the corner holds no number, the survey asks about the top of the left page, for "Pagina 12" in its middle.
  - Why so tight: a book on printed forms has form numbers in one corner, entry numbers and column headings, and the page numbers by hand. With more of the page, Haiku answered with the printed numbers, also when told to leave them out or to name the kind of each number. A test against 61 known pages in two such books read 28–29 of 37 and 18–19 of 24 exactly with the tight corner, up from 13 and 17.
- **Misreadings.** A reading that agrees with neither neighbour, where the neighbours agree across it, is left out. The survey pins no reading that no neighbour agrees with.
- **Repairs of digits.** An ornate hand gave runs of misreadings that agreed with each other, and they looked like a new start of the numbering.
  - The survey puts back missing leading digits (127 for 1127). It repairs a wrong digit other than the last (915 for 215), and a digit read two times (2446 for 246).
  - It repairs only towards a line that at least three near readings share, and more readings than the reading itself. Once, a lone pair with the same misreading pulled correct readings to it.
  - It does not repair a wrong last digit, because a missing or inserted leaf reads the same.
- **What it saves.** The readings become Page pins from the vision model, in the Volume facts of the data folder (`citations/volume-facts/`), for all datasets. A hand pin has priority over a vision pin. The app keeps readings in the cache with the others (`.vision-readings`). So a survey that runs again asks only what it has not read.
- **_Survey page numbers_** runs only the survey of the shown Volume, from the same menu, to try it alone. It reads each Image again and ignores the kept readings. Its Page pins replace the earlier pins of the Volume, by hand and by the vision model, because a new survey starts the numbering again. Before that, the Scan viewer says how many hand pins it removes, and waits for the person to continue.
- The survey is with the Reader, in `myheritage/vision/survey.ts`. A download stays only an Astia download.

## The page bubble

The person checks and corrects the numbering by hand, also without the vision model.

- **A transparent bubble over the top left corner of the scan** shows the pages that the Page pins put on the shown Image, as the estimates count them. A Page numbers switch in Settings shows it, not the Assistant. The number is plain where a pin is on that Image, and its tooltip says who set it. It has "≈" where the app counts it from the pins around it. Without pins, it shows the numbering of the book.
- **A click takes the page** written there, or the two pages of a spread ("4-5"). The app saves it as a hand Page pin. It replaces only a pin on that Image, not the same page on a near Image, because a book can have a page two times.
- **An empty value skips the Image** (a cover, or an empty or inserted leaf). The app counts the pages as if nobody filmed it, and the bubble shows "skipped".
- **A × removes a pin**, by hand or by the vision model. Then the app counts the Image from the pins around it.
- **_Clear page numbers_** in the menu removes each Page pin of the filming of the Volume, after the person continues. It shows while any Image has its pages read or set, and says on how many.
- **A run of skips.** One Volume needed over 100 skips. So two skipped Images with no other Page pin between them also skip each Image between. The app reads this rule from the pins at each count, not from a saved run. So when the person removes a page between two skips, the skips join.
  - At the ends of a run, the bubble shows "skipped · images 12–40", and a × removes that end. Between them, it shows "≈ skipped · images 12–40". It says "images" so that the numbers do not look like pages.
  - A page set in a run splits it. To skip a lone leaf after another skip, the person first sets a page between them.
  - The app does not save a vision page in a run skipped by hand.
  - Only the pins of the shown filming tell skips apart. A pin of an earlier filming stays a skip of its own Image (`alone`). A one-time script changed the pins saved before the rule, so that each Volume skips what it skipped before.

## Considered options

- **A survey at import.** Rejected: an import does not reach Astia, and it works without a key. It would also read Volumes that nobody opens.
- **An automatic survey when each download finishes.** Rejected for now (Heikki chose to ask): it uses a model without a request.
- **Read the page number on each Image that Vision Match asks about instead.** This leaves the numbering of a Volume unknown until each reference has a search. It also costs one reading for each search, not a few for each Volume.
- **Save a run of skips when it is set.** Rejected: a rule read from the pins at each count is more logical (Heikki).

Amended 2026-12-04: the code moved in the layout change. `citations/volume-facts/` is now `books/volume-facts/`.
