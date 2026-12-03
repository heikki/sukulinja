# A MyHeritage export stays a way in

ADR-0016 and ADR-0021 planned to remove `citations/myheritage/` after all Church-book references of Heikki had a Mark. The folder, `link_by = 'vision'` and the `rejections` table were to go in one schema change. Heikki decided (2026-11-15) that the app continues to read a MyHeritage GEDCOM export, for other people who start their tree from one. The app also keeps what it needs to work through the references of that export: their estimates, Matches and Vision Match (ADR-0029).

- **The MyHeritage import stays**, as a way to start a new dataset. The words "until it is removed" of ADR-0021 no longer apply. An import still only makes a new dataset. Nothing goes back to MyHeritage.
- **`citations/myheritage/` stays** with it. Record ranges, Page pins, estimates, Matches, the Reader and Vision Match are how an imported reference reaches its scan.
  - Amended 2026-11-24: the **Volume facts** file of each Volume moved to `citations/volume-facts/`, because the Volumes tab and Storage also use it. It holds the Page pins and their mark, the Record ranges and villages saved next to them, the filming and its copy in the Offload folder.
  - The record parser, the resolution of a reference, the Marks and Matches of the dataset and the Re-scan report stay here.
  - A Mark at the entry still converts a reference (ADR-0016). So the person works through a reference one time, and then it is an Entry as any other.
- **What was only for the datasets of Heikki goes.** These are one-time scripts over them, and fixes of their data. Those stay out of the import (as before).
- **What only a re-import into the dataset needed goes** (Heikki, 2026-11-15), with the Rejections, which the app no longer writes or reads (ADR-0029). Schema 10 drops the `rejections` table and the Changes of an undone import. It removes what the Change of an import said about a merge (`merged`, `lost`), and what the Change of a Discard said about a Rejection. It is the one step that drops Changes. Heikki asked for this exception to ADR-0018, because those Changes told of something that the app no longer does. An older local pins file loses its Rejections at its next write.

## Consequences

- The list of MyHeritage leftovers loses its part "waits until each reference has a Mark". That code stays. It does not wait for removal.
- Open: how well the estimates serve the export of another person, which cites other parishes. The shipped Page pins are the work of Heikki on his parishes. So another tree has fewer of them, and Vision Match is more important there.

Amended 2026-12-04: the code moved in the layout change. `citations/volume-facts/` is now `books/volume-facts/`.
