# A place holds the village and farm

MyHeritage writes the location of a residence as its `ADDR`, with no `PLAC`. It is the chain of a church book: "farm, village, parish, province, country". The other Facts of the tree name their place in `PLAC`. So a residence and a baptism on the same farm were in different fields.

GEDCOM 7 says which is which. `PLAC` is a list of jurisdictions from the lowest to the highest. It can go down to "a specific building, farm, or cemetery". The payload of `ADDR` is the address "as it would appear on a mailing label". Finnish guides also write the village and farm into the place (_Sukututkimustavan linjaaminen_ of HuMo-gen), but with the parish first. Heikki chose the GEDCOM way: the full chain is the place, and an address is a mailing address.

- **The import reads a file as the file writes it.** An `ADDR` stays an address, whatever it holds. The app does not guess what a file meant. Heikki decided this after a first version in which the import moved it.
- **A script converts the datasets of Heikki,** `scripts/tidy-places`, not a migration. It is data of his trees, not a rule for each dataset.
  - When a Fact has only an address, the address becomes its place and its `ADDR` goes.
  - The exception is a mailing address: an address with a postal code ("00100", "97008-7922").
  - The script writes one Change on nothing that says how many Facts changed.
  - The person runs it again after the import of a MyHeritage export.
- **The _Address_ field of the form is for a mailing address,** and its hint says so. The _Place_ field grows to the lines of the chain. It suggests the places of the dataset while the person types.
- **The app writes an address edited in the app as a full `ADDR`.** The parts from an import go, because GEDCOM 7 uses the payload before the parts.

## Considered options

- **The parish in the place, and the village and farm in the address.** Rejected: no source says so. The GEDCOM `ADDR` is a mailing address, and other programs would read the village as a street.
- **The import moves an address with no place to the place.** Done first, then rejected: the import would rewrite what a file says from a guess.
- **A migration (schema 6).** Done first, then rejected: the conversion of one tree does not belong in the schema of each dataset. The datasets that ran it went back to schema 5. Their data was already converted.
- **Also find a mailing address by a house number.** Rejected: farms have numbers ("No. 16"), so a number says nothing.

## Consequences

- There is no schema change.
- The Change kind `addresses-to-places` belongs to the script.
