# What a converted reference said of where it is goes on its Entry

This amends ADR-0013, ADR-0016 and ADR-0019.

A hand Mark on an Image set the `page` of a reference to the address of the Image. It kept the MyHeritage URL next to it as `original_page`. A converted Citation kept that URL for two reasons. The panel could read its reference again for a short label ("p. 12", or the date of an index). And the Citation stayed a **Record pin**. A GEDZIP carried it as `NOTE Original page:`, which only Sukulinja reads. Heikki (2026-11-26): drop `original_page` fully, and keep the facts of the label with the Entry, in fields that other programs understand.

So schema 17 does these things:

- **A Conversion writes on its Entry where the reference said the entry is.**
  - The page number of a rippikirja goes in the new `entries.book_page`.
  - The date of the baptism or marriage of an index goes in the date of the Entry itself (ADR-0033), where the Entry has none. The date of a birth alone is not the date of the Event.
  - The step reads both one time from the converted text ("Sivu: 12", "Ristiäiset: 29. Marras 1829 - …").
- **The short label of the panel** for a Citation of an Image is the page number of its Entry, or else the date of its Event.
- **The export writes the page number in `PAGE`** ("…(1859-1868), s. 12. Kansallisarkisto, Astia, kuva 25. https://…", as ADR-0019 planned). The import reads it back. The date is the `DATA DATE` of the citation, as before.
- **A hand Mark does not change the page.** The `page` of a reference is always its own. Its Link holds the Image, which the export writes as its `OBJE`. A Conversion sets the page to the address of the Image. Where a Mark had moved the page of a reference aside, the step gives it back.
- **A converted Citation is not a Record pin.** The Estimates of the other references of its Film lose it as a pin. A Record range or a Page pin that a Mark saved stays.

## The Entry pane

Heikki (2026-11-26) asked for the page and the text in the place where the person enters the Entry.

- **The Entry pane has a Page.** The app saves it in `book_page` with the dates and place.
  - It starts from the page numbering of the Image (ADR-0032) where there is one. This has priority over the "Sivu" of a record, because the numbering of the book is where the entry is.
  - On a spread, it starts from the half where the middle of the Box is. It follows the Box there until the person types a page.
  - An Entry with a saved page keeps it.
- **It shows the text of the Entry**, to read and change. When the person places a reference, the text starts from the transcription of the record, as the Conversion saves it. A changed text belongs to the Entry.
- **A farm named in full stays whole** in Place. "No. 15 Haukivuori" in Haukivuori does not become "Haukivuori 15". Only a farm that is a number joins its village.

## Consequences

- An export has no `NOTE Original page:`. The app reads that note in an older GEDZIP as any note. So a reference with a hand Mark in such a file comes back with a citation of the address of the Image (Heikki: the app does not have to read older GEDZIPs as before).
- Entries merged into one keep what either one said.
- A converted index reference whose Entry had its own date keeps that date.

## Amended 2026-12-01

Heikki (2026-12-01) asked for two changes to the Entry pane.

- **The Page starts from the numbering of the Image only where it is sure.** This is when the page numbers of the Volume have the checked mark, or when a person set the pages of the Image by hand. The pane does not offer a page counted from the pins around the Image, or read by vision. Then it offers the "Sivu" of the record.
- **The Place of a household line is the Maatila, Kylä and Hallintoalue of the record, then Suomi** ("Tuorila, Wäisälä, Pieksämäki, Suomi"). This is how the Facts of the tree write a place (ADR-0024). So the save supports the Fact that the import made.
  - The app leaves out a part that the record does not give.
  - Heikki (2026-12-01) wanted this simple rule with no exceptions. A farm that is a number no longer joins its village, and the app drops nothing as a repeat.
  - The app does not read the "Asuinpaikka" of the record, because it ends in a province and "Finland".
  - At save, a place typed with a comma gets the parish of the Volume and Suomi after it, unless it ends in Suomi.
