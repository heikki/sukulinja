# An estimate starts from the reference alone

The app shipped Page pins, Record ranges and village lists for 160 Volumes in `pins.json`. All of them came from the parishes of Heikki. The MyHeritage import stays for other people (ADR-0030). So Heikki decided (2026-11-15) that the app ships no pre-generated data. An estimate starts from the book, years and page of a reference, and from the list of Volumes of Astia.

- **`pins.json` is gone**, with the layer that the app read under the pins of the data folder. A new data folder has no pins. Page pins and Record ranges come only from the Marks of the person, or from what the vision model reads in the app. They go into the local file of ADR-0013, which the datasets of the folder share. An estimate still learns from them.
- **Without a Page pin, the app counts a page from the first Image of the Volume.** For a rippikirja, each spread has one number. For a lastenkirja, each spread has two. A rippikirja also gets two when the cited page would not fit the Volume with one number for each spread. A cited page past the end still links only the Volume.
- **Page runs** (2026-11-15). A Volume can number its pages again from the start, for the parts of one book. Heikki says that this is rare. So the app reads Page pins in Image order as runs. A new run starts where the numbers go back.
  - The app counts a page in each run that its pins reach.
  - The Record pins around the record choose among them, because MyHeritage numbers the records of a film in Image order. Without Record pins, the app takes the first run. (2026-11-23: for a Doubled volume, that is the first copy, as Heikki asked, not the run with the most pins.)
  - A lone pin that goes back, where the next pin continues the run, is an aside. It is a misread page, pinned as cited.
  - Two pins of one page replace each other only within ten Images.
- The app reads the village of a Volume from its label in Astia ("Haapakoski - Längelmäki"). There is no list of villages for each Volume, other than what is already saved.

## Consequences

- The estimates of a Volume without pins are often several Images wrong. So Vision Match must read page numbers to find its way. The next plan: a page survey of a Volume, and the location of all references of a Volume at one time.
- A stale pin no longer says where the app kept it. (`scripts/check-rescans` checked only the pins of the data folder. It was removed on 2026-11-18.)
