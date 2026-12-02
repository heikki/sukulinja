// The facts of each Volume, for all datasets of a data folder: its Page pins,
// the mark of its page numbers, and the Record ranges and Record pins of its
// film from the MyHeritage references. pins.local.json of the data folder keeps
// them (files.ts). The Offload folder also keeps them beside the Images of the
// Volume (archive.ts).

import type { Box, PageMark, Provenance } from '@/common/types';

// A pin on an Image keeps the Astia file id of that Image, which tells its
// filming. After a new scan, the Image number is another page, and the app
// leaves the pin out (see filming.ts).
export interface PagePin {
  image: number;
  pages: number[];
  // On a pin with no pages: the pin skips only its own Image, not the Images
  // between it and the next such pin (see common/page-numbering).
  alone?: boolean;
  note?: string;
  by?: Provenance;
  fileId?: string;
}

// A range of MyHeritage record numbers, with both ends.
export interface RecordRange {
  from: number;
  to: number;
}

// A record that is on this Image, by its MyHeritage Record number.
export interface RecordPin {
  record: number;
  image: number;
  by?: Provenance;
  // The location of the entry on the Image, from the vision model.
  box?: Box;
  fileId?: string;
}

// The known data of one Volume: its Page pins, the Record ranges on its film,
// and its Record pins. It also gives the villages that the app found in it,
// when a book is split in parts with no village ranges in their labels.
export interface VolumePins {
  title?: string;
  pages: PagePin[];
  // The mark that a person put on the page numbers. 'checked' means that a
  // person checked them, and they are locked until the mark goes. 'none' means
  // that the Volume has no page numbers. They are then locked, and a cited page
  // places nothing in it.
  mark?: PageMark;
  // The time of the last change (ISO), for the copy in the Offload folder. The
  // app keeps the later of the two copies as a whole.
  saved?: string;
  villages?: string[];
  ranges?: RecordRange[];
  records?: RecordPin[];
}

// One reference that is in a Volume, with its Image when known. This is a
// reference with no page, a reference in a Volume that its book does not match,
// or a reference pinned only to its Volume. The key is the URL of the
// reference.
export interface ReferencePin {
  volumeId: string;
  volume: string;
  image?: number;
  by?: Provenance;
  box?: Box;
  fileId?: string;
}

export interface Pins {
  volumes: Record<string, VolumePins>;
  references: Record<string, ReferencePin>;
}

// True when a person saved the pin by hand. A pin tells who saved it. A missing
// `by` means a hand pin. This covers every local file from before the vision
// model.
export function isHand(pin: { by?: string }) {
  return pin.by !== 'vision';
}
