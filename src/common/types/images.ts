// The base types of a location on an Image and of the source of a reading.
// Citations, Photos and the page numbering share them.

// The source of a pin: a person saved it by hand, or the vision model saved it.
export type Provenance = 'hand' | 'vision';

// The location of an entry on an Image, in whole pixels of the full-size Image.
// GEDCOM CROP holds it in this form (ADR-0013). The Scan viewer scales it with
// the open Image. A vision reading gives fractions, and the app scales them in
// the same way.
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}
