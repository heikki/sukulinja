// The Church-book references in the citations of a source program, as the rest
// of the Citations use them (ADR-0016).
//
// citations.ts knows two kinds of Citation. A Citation of an Image has its Link
// stored on it. A References port reads and resolves a reference. The only port
// now is the MyHeritage port (myheritage/), which stays as a way in (ADR-0030).
// noReferences replaces it when there is no port. The Page pins of a Volume are
// not about references, so the Citations read them next to the port, not
// through it.

import type { BoxAt, ConversionTarget } from '@/common/operations';
import type {
  Link,
  LinkResolution,
  RecordView,
  VolumeChoices
} from '@/common/types';

import type { Annotation } from './annotations';
import type { Reader } from './myheritage';
import type { BookKind, Years } from './text';

// The church-book data of a Church-book reference, for every port.
export interface BookRef {
  parish: string | null;
  kind: BookKind | null;
  years: Years | null;
  page: number | null;
  // The date of the event, as precise as the source gives it, for a reference
  // to an index entry. Else the value is null.
  date: string | null;
}

export type { BoxAt, ConversionTarget };

// The result of a Conversion. It tells the Volume of the entry of the record,
// and if it confirmed a Match on that Image. It also tells the number of
// citations of the record that it changed, and the cited page that it saved as
// a Page pin, if any.
export interface ConversionDone {
  volume: string;
  confirmed: boolean;
  citations: number;
  pagePin: number | null;
}

// The result of a Discard: the Volume, and if it removed a Match. The removal
// of a Match only undoes the Vision Match that saved it.
export interface DiscardDone {
  volume: string;
  match: boolean;
}

// A citation row as a port reads it. It has the page of its reference (its
// original page, or its page), its text, and its Annotation. It also has its
// imported role, because a port can read the source record from it.
export interface ReferenceRow {
  page: string | null;
  text: string | null;
  role: string | null;
  // The Entry that it cites. An Entry belongs to the app, so such a row is not
  // a reference (ADR-0016).
  entryId: number | null;
  annotation: Annotation;
}

interface Refused {
  rejected: string;
}

export interface References<R extends BookRef = BookRef> {
  // The reference of the row, or null for a Citation that is not a reference.
  refOf: (row: ReferenceRow) => R | null;
  // The key of a Conversion of the reference. Every citation with the same key
  // shares the Conversion.
  recordKey: (ref: R) => string;
  // The source record that the text of the row transcribes, read into fields
  // for display. Null shows the text as it is.
  recordOf: (row: ReferenceRow) => RecordView | null;
  // The link target of the reference, with the saved data.
  resolve: (ref: R) => Promise<LinkResolution>;
  // The Link of each reference in the Volume, or null for a reference that
  // resolves in another Volume. The whole result is null when the Volume is in
  // none of their parishes.
  volumeLinks: (
    volumeId: string,
    refs: R[]
  ) => Promise<Array<Link | null> | null>;
  // The Volumes that each reference links in the parish archive, by id. A
  // reference in another parish gives none.
  archiveLinks: (archiveId: string, refs: R[]) => Promise<string[][]>;
  // The stamp changes when the resolution of references can change.
  stamp: () => Promise<string>;
  // Saves a Conversion at a target that passed the citable check. `volume` is
  // the label of its Volume.
  convert: (
    ref: R,
    target: ConversionTarget,
    volume: string
  ) => Promise<{ resolution: LinkResolution; done: ConversionDone } | Refused>;
  discard: (
    ref: R,
    at: BoxAt
  ) => Promise<{ resolution: LinkResolution; done: DiscardDone } | Refused>;
  // The Volumes that can hold the reference.
  volumeChoices: (ref: R) => Promise<VolumeChoices>;
  // Looks for every reference of `refs` on the Image `at` in one search. It
  // saves the Matches that it confirms (ADR-0029). For each reference in order,
  // it gives the new Links and the reason for no Match.
  findAllOnImage: (
    refs: R[],
    at: BoxAt,
    reader: Reader
  ) => Promise<Array<{ resolution: LinkResolution; missed: string | null }>>;
  // The citations with a Conversion of the reference at the entry, each with
  // its text as plain lines. A Conversion makes these Citations of their Image.
  // The result is empty for a Match that is not confirmed. It is also empty for
  // an old hand link at the Image or Volume.
  converts: (ref: R) => Converting[];
}

// A citation that a Conversion makes a Citation of its Image. It has its text
// as plain lines and the Role of the person in the entry, as the reference
// gives it. It also has the location of the entry in the book from the
// reference (ADR-0039). This is the page number in the book, or the date of its
// Event as a GEDCOM date.
export interface Converting {
  id: number;
  text: string | null;
  role: string | null;
  bookPage: number | null;
  date: string | null;
}

const NONE = Promise.resolve(null);
const NO_REFERENCE = 'There is no Church-book reference to change.';

// A dataset with no references. Every Citation is only what it says.
export const noReferences: References<never> = {
  refOf: () => null,
  recordKey: () => '',
  recordOf: () => null,
  resolve: async () => await Promise.resolve({ unlinked: 'unparsed' }),
  volumeLinks: async () => await NONE,
  archiveLinks: async () => await Promise.resolve([]),
  stamp: async () => await Promise.resolve(''),
  convert: async () => await Promise.resolve({ rejected: NO_REFERENCE }),
  discard: async () => await Promise.resolve({ rejected: NO_REFERENCE }),
  volumeChoices: async () => await Promise.resolve({ fits: [], others: [] }),
  findAllOnImage: async () => await Promise.resolve([]),
  converts: () => []
};
