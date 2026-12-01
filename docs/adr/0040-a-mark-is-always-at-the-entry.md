# A Mark is always at the entry, checked where every Citation of an Image is

Amends ADR-0016 and ADR-0026.

A Mark could say only which Volume a reference's record is in, or which Image, with no Box. The Scan viewer no longer makes either: placing a reference is a Mark at the entry, which converts it (ADR-0016), and confirming a Match gives the Match's Box. Heikki's own datasets held none (2026-12-01, counted read-only: 1 319 Matches, no hand Mark left unconverted). Whether an entry could be cited on an Image was meanwhile checked in three places: the Entries asked `images.imageToCite`, the Mark had its own copy in `myheritage/scans.ts` (in the reference's parish only), and whether an offloaded Volume keeps the Image was asked only by the operations, before either.

Heikki decided (2026-12-01):

- **Every Mark is at the entry**: a Volume, an Image and a Box, all three. A Mark at the Image or the Volume only is refused as a malformed request. The Link Certainty _Marked_ is then always at the entry; a reference only ever waits at a Match or an Estimate.
- **One check for every Citation of an Image**: `imageToCite` in the Images module (`images.ts`) answers whether an entry can be cited there, and in which Volume: the Volume in an archive it may be cited from, not re-scanned, the Image in its range and of its file, the Box on it, and the Image kept here if the Volume is Offloaded. An Entry made or moved and a Mark both ask it, with the same archives: the dataset's, then every parish's. A Mark is no longer held to the reference's own parish, whose name MyHeritage sometimes gives another archive's.
- **A Match is saved where an entry could be cited**, asked the same, in the reference's parish (where Vision Match looks).
- **A Discard is not asked**: taking a Box back is allowed on an Offloaded Volume, and refused only on a re-scanned one, as before.

## Consequences

- The offload refusal answers 400 in its words, as every other refusal to cite does, instead of 409.
- A reference whose Record number is unknown and whose page sits in a Volume it already links keeps a Reference pin with its Box, where an Image-only Mark used to leave only the Page pin.
- A stored Mark at the Image or Volume only is still read, as older versions saved it.
