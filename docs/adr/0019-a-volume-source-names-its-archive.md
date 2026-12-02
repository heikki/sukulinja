# A Volume's source names its archive, and a Citation of an Image reads as one

ADR-0039 amends this ADR: the page number in `PAGE` comes from the Entry.

A Citation made in the app cites the source of its Volume. The title of that source is only the label of the Volume ("I Aa:5 Pää- ja rippikirjat (1790-1796)"). Its `PAGE` is the address of the Image in Astia. This causes two problems.

- **Parishes share labels.** The app finds the source by the xref of the Volume. If that fails, it finds the source by title and publisher (ADR-0016). So the first Citation in a Volume of another parish with the same label cites the source of the first parish. This occurred on 2026-11-11 with two Volumes, `juva-5` and `mikkeli-5`. No dataset has such a pair yet.
- **An address alone does not lead back to the book.** A **Re-scan** changes each file id in it. Astia has changed its paths before. Another program or a printout shows only a string of numbers. A citation of a book of an archive names the archive, the book and the page. The National Archives and _Evidence Explained_ both do this (`.scratch/citation-practices/idea.md`).

The Astia address stays the source of truth. It is the Link that a Mark stores, and the `page` of the Citation. The change is in the name of the source and in how the app writes out a Citation.

- **The title of the source of a Volume starts with its archive**: "Juvan seurakunnan arkisto, I Aa:5 Pää- ja rippikirjat (1790-1796)". The title of the archive is as Astia gives it. Then title and publisher tell the source of one Volume from the source of another, as ADR-0016 intends. The creation of a Citation already finds the archive of the Volume, for the Link that it gives back.
- **A one-time script gives new titles to the current sources**, as for the conversion (ADR-0016). To find the archive of a Volume, the app must ask Astia, and a migration (ADR-0018) cannot do that. Until the script runs, a dataset has both forms of names.
- **The export writes the `PAGE` of a Citation of an Image as text, with its address last**: "Juvan seurakunnan arkisto, I Aa:5 Pää- ja rippikirjat (1790-1796), s. 123. Kansallisarkisto, Astia, kuva 45. https://astia.narc.fi/…". When the Citation does not know the page, the text leaves it out. The app makes the text from what the Citation holds: its source, its Link and its original page. It never stores the text. The GEDZIP and the 5.5.1 file both write it.
- **The import reads `page` back from the Link**, not from the text. That is the address of the Image, made from its Volume and file id, as a Mark sets it. A round trip gives back the same `page`.

## Considered options

- **Keep the address in `PAGE`, and put the text in a `NOTE`.** Rejected: each program looks in `PAGE` for the place of a citation in a source.
- **Store the text in `page`.** Rejected: `page` would then be both the key of the pairs in the merge and the text that a person reads. The app would also have to write the text again each time a Link moves.
- **Find the source only by xref.** Rejected: a source that comes back under another xref would get a second copy. Also, the label would still not name the parish.
- **Give the sources new titles in a migration.** Rejected: a migration runs when the database opens, without Astia.

## Consequences

- `create` and `convert` in `app-citations.ts` take the title of the archive of the Volume.
- The panel shows the source of a Volume by its new title, as for any source.
- The round-trip test covers a Citation of an Image with the text in `PAGE`.
