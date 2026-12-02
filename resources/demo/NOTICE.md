# bourbon.gdz

The House of Bourbon demo dataset (303 individuals, 139 families, 47 portraits). The app imports it into a new data folder at the first launch (`src/server/datasets/demo.ts`).

**Source**: [`D-Jeffrey/gedcom-samples`](https://github.com/D-Jeffrey/gedcom-samples) at commit `74040285d9e764d25d25c2f66ad1da710eeb391c`, in the `sample-bourbon/` subdirectory. The upstream license is `MIT OR CC0-1.0`.

**Packing**: a FamilySearch GEDZIP.

- `gedcom.ged` is the `bourbon.ged` of upstream, without changes (GEDCOM 5.5.1 from Ancestris).
- Next to it are the 55 files that its FILE lines name, at the same paths under `photos/` and `actes/`.
- The upstream photos that no FILE line names, and `geo_cache.csv`, are not included.
- Each entry has a fixed timestamp of 1980-01-01. Photos are stored, and text is deflated. So a new packing of the same commit gives the same bytes.

**Image provenance**: the portraits come from Wikimedia Commons, and their file names identify them. Almost all of them are paintings by old masters of European royalty who died long ago. They are in the public domain as PD-Art. If you distribute this file, think about adding the Wikimedia attribution for each file again, because upstream did not keep it.
