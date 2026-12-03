# The Scan viewer runs Vision Match on an Image's estimates

Heikki (2026-11-15) wanted to try the vision pass from the app before he decides if the assistant should use it. On a reference whose Link is an estimate, he wanted to see how near the Match is, what it costs and how long it takes. Until then, only a script (`scripts/match-citation-scans`) ran the pass, over a full dataset. The app never called a model for it. The vision scripts were removed on 2026-11-18, so now only the app runs the pass.

- **The Reader and the matcher are in the server**, in `src/server/citations/myheritage/vision/`, because they search the references of MyHeritage. The scripts use them from there. They stay with that folder (amended 2026-11-17: ADR-0030 keeps it).
- **_Locate estimates on this Image_** is in the menu of the Scan viewer while the Assistant is on, when Links of the shown Image are estimates there.
  - It looks for all of them, one for each record, in one question about that Image.
  - It uses the model chosen in Settings (_Vision Match_, Haiku by default) and the key of the Assistant (ADR-0025).
  - For those that it does not find there, it then looks on the Images around it, with one question for each Image, nearest first. It goes as far as the Confirmation of the script looks (three Images in each direction), until it finds all.
  - It reads no page numbers or dates, as the search of the script does, because the estimate already put it near.
- **Its summary** says how many it found and what that cost. The Boxes that it found show on the scan while the summary is open. The references that it did not find stay under Estimate next to it. **_Undo all_** there takes back each Match that it found, as a Discard of each would.
- **The app saves a Match that it confirms as the script saves one.** It is a suggestion with its Box. The person confirms it (a Mark) or discards it in the Scan viewer. Nothing gets a Mark. As with the script, the save of a Match writes no Change.
- **A Discard of a Match only undoes it** (amended 2026-11-15). The Link goes back to the estimate, and the app keeps nothing else: no Rejection and no Change. It undoes a search. It does not record that the entry is not there. A later search can find the same Match again. The app no longer writes or reads the old `rejections` table, and the table goes with the rest (ADR-0016).
- **No accuracy gate.** The script saved nothing until `scripts/evaluate-reader` showed that the model confirms at most 1% of decoys, because the script ran without supervision. The person checks a search from the Scan viewer immediately, so it has no gate. Both scripts were removed on 2026-11-18.
- **It says what it cost**: the questions, how many of them earlier readings answered, what the others cost, and the seconds. The app keeps the readings in `.vision-readings` in the data folder. The app scales scans and cuts them to a region with `Bun.Image` of Bun, on any system (2026-11-16, Heikki). Before, it used `sips` of macOS.

## Considered options

- **Give the assistant a tool for it immediately.** Not yet: the trial shows if it is worth it.
- **A model setting shared with the assistant.** Rejected: the reading of handwriting can need a larger model than the answers to questions.
- **The search of the script, for one reference or for each reference on the Image in turn.** Tried first (2026-11-15), then dropped: one question about the full Image was as good and much faster.
