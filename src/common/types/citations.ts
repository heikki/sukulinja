import type { EntryEvent, EntryFields } from '../entry-events';
import type { BookKind, Years } from './books';

export interface CitationRow {
  id: number;
  source: string | null;
  // It names the source better than the collection does: "Haukivuori · Pää- ja
  // rippikirjat 1821–1837 · p. 2".
  reference: string | null;
  // The location in the Volume that a Church-book reference points to. This is
  // the page, "p. 135", or else the date of the entry, "3.3.1761". A Citation
  // of an Astia Image gives the Image, "Image 13".
  entry: string | null;
  // The same as `entry`, but from the reference, also after a Conversion
  // (ADR-0016). The value is null for a Citation made on an Image or on another
  // source.
  referenceEntry: string | null;
  page: string | null;
  // The value is null for other Citations, which show `text` as recorded.
  record: RecordView | null;
  text: string | null;
  // Only such a Citation can get a Link.
  churchBook: boolean;
  // Citations with the same recordKey are the Citations of one record. They
  // share one Conversion and its Box. A Citation with no Church-book reference
  // has its own recordKey.
  recordKey: string;
  citedPage: number | null;
  cited: CitedBook | null;
  // The ids of the Facts that the Citation supports (ADR-0022). These are Facts
  // of its person and of the marriages of that person.
  supports: number[];
  // The Entry that the Citation cites (ADR-0026). Everyone in the entry cites
  // this Entry. The value is null when the Citation cites no Entry.
  entryId: number | null;
  // The Event that the Entry records (ADR-0033). The value is null when the
  // Event is not known, or when there is no Entry.
  event: EntryEvent | null;
  // The dates and the place that the Entry gives (ADR-0033). The value is null
  // when there is no Entry.
  fields: EntryFields | null;
  // The Role of the person in the Entry. This is one of the Roles of its Event.
  // The value is null for no Role, or when there is no Entry.
  role: string | null;
}

export interface CitedBook {
  parish: string | null;
  kind: BookKind | null;
  years: Years | null;
}

export interface RecordView {
  name: string;
  fields: RecordField[];
  household: HouseholdMember[];
}

export interface RecordField {
  label: string;
  value: string;
}

export interface HouseholdMember {
  relation: string | null;
  name: string;
  born: string | null;
}

// The source of the location of a Link. A person sets it with a Conversion
// ('hand'). The vision model suggests it ('match'). Or a count estimates it
// ('estimated').
export type Certainty = 'hand' | 'match' | 'estimated';

// The basis of an estimate: the Page pins of the Volume, or the usual numbering
// of the Book.
export type EstimateBasis = 'pins' | 'numbering';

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

// A Link has a Box only when it points at the entry. A Link to the Volume only
// has no Image, and its `url` opens the first Image of the Volume. A Split
// reference has one Link for each candidate Volume.
export type Link = {
  volumeId: string;
  volume: string;
  url: string;
  // The title in Astia of the archive that holds the Volume: "Pieksämäen
  // seurakunnan arkisto". It is unset when Astia does not give it.
  archive?: string;
} & LinkTarget;

// The union lists only the pairs that occur.
export type LinkTarget =
  | {
      precision: 'entry';
      image: number;
      box: Box;
      certainty: 'hand' | 'match';
    }
  | {
      precision: 'image';
      image: number;
      certainty: 'hand' | 'estimated';
      // Only an estimate sets it.
      from?: EstimateBasis;
    }
  | { precision: 'volume'; certainty: 'hand' | 'estimated' };

// The reason why a Church-book reference has no Link. Most reasons are facts
// about the books. Only `astia-error` can go away.
export type Unlinked =
  // The app cannot read the reference as a parish, a book and years.
  | 'unparsed'
  // The app does not know the archive of the parish in Astia.
  | 'no-archive'
  // No Volume fits the years.
  | 'no-volume'
  | 'not-digitized'
  | 'no-images'
  // A request to Astia failed.
  | 'astia-error';

// `archive` names the archive of the parish, as in a Link, when the app looked
// through the books of the parish. Then you can browse its Volumes for the
// entry.
export interface UnlinkedResolution {
  unlinked: Unlinked;
  archive?: string;
}

export type LinkResolution = { links: Link[] } | UnlinkedResolution;

// The server streams one line when each Citation resolves.
export type CitationLinks = { citationId: number } & LinkResolution;

// The answer of the `volume` operation: the data from Astia about a Volume.
// This data does not change while the app runs. `images` has the viewer URL of
// each Image, in order. `archive` is the title of the archive of the dataset
// that holds the Volume. It is null when no archive holds it, or when Astia
// does not give it. The people that cite the Volume can change, so the
// `volumeCitations` operation gives them.
export interface VolumeContents {
  images: string[];
  archive: string | null;
}

export interface VolumeCitation {
  personId: number;
  citation: CitationRow;
  link: Link;
}

// A pin on an old filming of its Volume, after Astia replaced the filming. A
// switch to the new filming leaves this pin out. The data folder or the
// Conversions of a dataset hold the pin, on its Image. A Page pin gives its
// pages. A Record pin gives its record. A Reference pin gives the URL of its
// reference.
export interface StalePin {
  kind: 'page' | 'record' | 'reference';
  by: Provenance;
  image: number;
  pages?: number[];
  record?: number;
  url?: string;
  recordKey?: string;
}

// `cached` is the Image count of the shown filming. `images` is the Image count
// of the new filming. The endpoint answers null when the list of the Volume is
// the same as the cache.
export interface Rescan {
  cached: number;
  images: number;
  stale: StalePin[];
}
