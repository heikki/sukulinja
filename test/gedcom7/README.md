# GEDCOM 7 test material

- `maximal70.gdz`: the GEDZIP of FamilySearch that uses every standard GEDCOM 7 tag, with media. It comes from [gedcom.io/tools](https://gedcom.io/tools/) (`https://gedcom.io/testfiles/gedcom70/maximal70.gdz`), a part of [FamilySearch/GEDCOM](https://github.com/FamilySearch/GEDCOM), under the Apache License 2.0. Downloaded on 2026-10-21.
- `validate.ts`: checks a `gedcom.ged` against GEDCOM 7 with [@domorium/validator](https://github.com/lavich/domorium) (MIT). `gedcom551.test.ts` uses the same validator.
