// Checks a gedcom.ged against the rules of GEDCOM 7 with @domorium/validator.
// The validator has the schemas of the specification, so nothing is fetched.

import { GedcomDocument } from '@domorium/validator';

// The problems that the validator finds. A tag at a position where GEDCOM 7
// does not allow it is only a warning there (VAL001). But the standard forbids
// it, so it counts. Other warnings do not count.
export function gedcom7Errors(text: string) {
  return new GedcomDocument()
    .createDocument(text)
    .getErrors()
    .filter((e) => e.level === 'error' || e.code === 'VAL001')
    .map((e) => `${e.code} ${e.message}`);
}
