# A Conversion is always at the entry, checked where every Citation of an Image is

This amends ADR-0016 and ADR-0026.

The old name of a Conversion was Mark. A Mark could say only which Volume held the record of a reference, or which Image, with no Box. The Scan viewer no longer made either. The placement of a reference was a Mark at the entry, which converts it (ADR-0016). The confirmation of a Match gave the Box of the Match. The datasets of Heikki held none (2026-12-01, counted read-only: 1 319 Matches, and no hand Mark without a conversion).

In the meantime, three places checked if an entry could be cited on an Image:

- the Entries asked `images.imageToCite`;
- the Mark had its own copy in `myheritage/scans.ts`, in the parish of the reference only;
- only the operations asked if an offloaded Volume keeps the Image, before either of the others.

Heikki decided (2026-12-01):

- **Each Conversion is at the entry**: a Volume, an Image and a Box, all three. The app refuses a Conversion at the Image or the Volume only, as a malformed request. So a Link placed by hand is always at the entry. A reference waits only at a Match or an Estimate.
- **The code and the glossary call a Mark a Conversion** (`convert`, the Certainty `hand`, the Change kind `convert`). It is the step that turns a reference into a Citation of its Image.
  - The user never sees the word. The menu keeps _Place entry_, and Changes says _Placed the entry_.
  - Entry is the word of the user for the result. So a Link placed by hand gets no label of its own.
  - It has no chip in Sources in the person panel. It has no heading in _People here_ in the Scan viewer, where these Entries come first. The groups below have the headings _Matches_ and _Estimates_.
- **One check for each Citation of an Image.** `imageToCite` in the Images module (`images.ts`) answers if an entry can be cited there, and in which Volume. It checks these things:
  - the Volume is in an archive that it can be cited from, and it is not re-scanned;
  - the Image is in its range and is of its file;
  - the Box is on the Image;
  - the Image is kept here, if the Volume is Offloaded.

  A new or moved Entry and a Conversion both ask it, with the same archives: those of the dataset, then those of each parish. A Conversion no longer has to stay in the parish of the reference. MyHeritage sometimes gives the name of that parish to another archive.

- **The app saves a Match where an entry could be cited.** It asks in the same way, in the parish of the reference (where Vision Match looks).
- **A Discard does not ask.** The removal of a Box is allowed on an Offloaded Volume. The app refuses it only on a re-scanned Volume, as before.

## Consequences

- The offload refusal answers 400 with its words, as each other refusal to cite does, not 409.
- A reference can have an unknown Record number and a page in a Volume that it already links. Such a reference keeps a Reference pin with its Box. Before, a Mark at the Image only left only the Page pin.
- The app still reads a stored hand link at the Image or the Volume only, as older versions saved it.
- Schema 18 renames the Changes of kind `mark` to `convert`.
