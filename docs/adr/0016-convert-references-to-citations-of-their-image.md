# A reference Marked at the entry becomes a Citation of its Image

ADR-0038 amends this ADR: the Entry of a converted Citation identifies it, not `added_in_app`. ADR-0039 also amends it: there is no original page and no Record pin.

_ADR-0030 amends this ADR: `citations/myheritage/` stays for MyHeritage exports that the person imports later. Only the `rejections` table goes (schema 10)._

A **Church-book reference** from MyHeritage reaches its scan through everything in `src/server/citations/myheritage/`: Record ranges, Page pins, Record pins, Reference pins and the vision pass. The plan is to stop the MyHeritage import step by step, and remove that folder with it. A reference that a person Marked by hand at the entry already cites its Image (ADR-0013). It is different from a Citation made in the Scan viewer only by its source, its text, `added_in_app` and `original_page`.

Now the app converts such a reference into a Citation of its Image, with the current columns. This is its **Conversion**.

- **It belongs to the app.** The app sets `added_in_app`. **A Citation made in the app is never a Church-book reference**, whatever its pages.
- **It cites the source of the Volume** (Kansallisarkisto, Astia). That is the source that a Scan viewer Citation in the Volume cites.
- **Its text is the transcription of the record as plain lines.** The app reads it one time at the conversion: the name, the shown fields and the household rows.
- **Its original page keeps the MyHeritage URL.** On a Citation made in the app, the original page is the page that it cited before it cited the Image. It is the provenance in the `NOTE Original page:` of the GEDZIP, and the key by which a re-import knows it.
- **When:** a Mark by hand at the entry, or the confirmation of a Match, converts each citation of the record. A one-time script converts the citations that already have a Mark. These stay references: a Mark at the Image or at the Volume only, an unchecked Match, an Estimate and an Unlinked reference.
- **Re-import:** before pairing (ADR-0013), a Citation made in the app with an original page replaces the citation of the export for the same person at that page, under another source. The import converts a new reference of a record that is already converted.
- **It still counts as a Record pin.** The app reads it by its original page, so the other Estimates of its Film do not get worse. No Mark or Discard writes to it.
- **Nobody can delete it**, as nobody can delete an imported citation. The next MyHeritage import would bring the reference back without a Mark. (ADR-0021 removes this rule: a person can delete any Citation.) Its Box moves within its Volume.
- **The parish archives of the dataset** come from its remaining references and from the Volumes that its Citations of Images cite.
- **Exports write nothing new**: the result is a Scan viewer Citation with `NOTE Original page:`.

## Considered options

- **A new column that marks a converted Citation.** Rejected: `added_in_app` and `original_page` already say it. Each path for Citations made in the app applies without a change: the export, the 5.5.1 file that leaves out _Added in Sukulinja_, and the move of a Box. A schema change would also mean a new import of each dataset.
- **Keep the source and text from MyHeritage, and only stop the reading as a reference.** Rejected: a re-import takes the part of the source program from the new export. So the text of the record would come back each time. The reader in the folder would have to stay to show it.
- **Convert one Citation at a time, from a _Convert_ action.** Rejected: there is no reason to leave a reference with a Mark at the entry without a conversion.
- **Convert a Match without a confirmation.** Rejected: a Citation would claim what only the model said.
- **Let the re-import bring the reference back next to it.** Rejected: that gives a duplicate for each conversion, on each import.
- **Use the places of the tree as the parishes of the dataset.** Rejected: place names do not map reliably to the parish archives of Astia.
- **Allow the deletion of a converted Citation.** Deferred until the MyHeritage import stops. Then nothing would bring the reference back.

## Consequences

- `citations.ts` reaches references only through a port that the MyHeritage folder implements. At the end, an empty port replaces the folder.
- The app finds the source of a Volume by its own record, not by the Citations that cite it.
- The Scan viewer offers _Delete_ from the `deletable` of a Citation, not from `madeInApp`.
- The folder, `link_by = 'vision'` and the `rejections` table go in one schema change, after the MyHeritage import stops and no reference is left.
