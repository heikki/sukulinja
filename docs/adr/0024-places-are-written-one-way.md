# Places are written one way

After ADR-0023, the place of a residence is the full chain of MyHeritage: "farm, village, parish, province, country". The other places of the tree come from the indexes of FamilySearch and from hand entry: "Laukola, Haukivuori, Haukivuori, Mikkeli (St. Michel), Finland", "Pieksamaki, Mikkeli, Finland", "Jämsä, Suomi". The same parish and country had many forms, and the chains were long for the panel. Heikki (2026-11-13) chose one form: "(farm,) village, parish, Suomi". For example: "Laukola, Haukivuori, Suomi".

- **A place in Finland ends in Suomi,** also when it says "Finland".
- **The province or region is left out.** This is a lääni ("Mikkeli (St. Michel)", "Viipuri") or the maakunta of a cemetery ("Keski-Suomi", "Southern Savonia") between the parish and the country. The parish tells which province it was in.
  - The script removes it only when something comes before it. So "Mikkeli, Finland", the town, stays.
  - Some provinces have the name of their town: Mikkeli, Kuopio, Viipuri, Vaasa, Oulu, Hämeenlinna. The script takes such a name for the province only in the forms of MyHeritage and FamilySearch: with its Swedish name, or before "Finland".
  - So a tidied "Haukivuoren hautausmaa, Mikkeli, Suomi" keeps its town when the script runs again. A hand-written "Kirvu, Viipuri, Suomi" keeps its province.
- **The parish has its Finnish name, in one spelling.** "Juva (Jockas)" becomes Juva, and "Pieksamaki" becomes Pieksämäki. A rural parish has the name that Astia gives its archive: "Mikkelin maaseurakunta". Heikki chose this over the municipality, Mikkelin maalaiskunta. A table in the script holds the parishes with other spellings.
- **A village with the name of its parish has the name one time.** The church village "Haukivuori, Haukivuori" becomes Haukivuori (Heikki, 2026-11-13). The same applies to any part with the name of the part above it, also the municipality of a cemetery.
- **The farm stays** when the chain has one. Heikki chose this over a strict "village, parish, country".
- **A script does it,** `scripts/tidy-places`, run on the datasets of Heikki (Heikki, 2026-11-13). The name table belongs to this tree, not to the app.
  - After the step of ADR-0023, it rewrites the place of each Fact. It keeps a copy of the database from before.
  - It writes one Change on nothing that says how many places changed.
  - The coordinates and notes of a place stay, because it is the same place.
  - The script stays, to run again after an import. (For a short time it was schemas 7 to 9. No dataset opened with them.)
- Places outside Finland stay as written.
- **The import keeps places as the file writes them.** The app does not rename a GEDCOM that it reads in.

## Considered options

- **Only village, parish and country.** Heikki rejected this: the farm would be lost.
- **Finland instead of Suomi.** Heikki chose Suomi.
- **A migration.** Heikki rejected this: the app would carry the name table of one tree and run it on each dataset.

## Consequences

- There is no schema change. The Change kind `places-tidied` stays for the Changes of the script.
- Still open: the old spellings of the villages and farms ("Wehmais", "Kyrckoby"). Those need a way to rename a place everywhere.
- 2026-11-18: the script was removed, because nothing ran it any more. The assistant now tidies places, and later the checks of `.scratch/tree-quality/spec.md` will. The Change kinds `addresses-to-places` and `places-tidied` stay for the Changes that the script made.
