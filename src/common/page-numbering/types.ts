// The types that the server and the client use for the page numbers of a
// Volume.

import type { Provenance } from '@/common/types';

// The page numbers on an Image of a Volume, as the estimates count them from
// the Page pins (ADR-0032). `by` tells who read them on this Image. It is null
// when the count comes from the pins around the Image.
export interface ImagePages {
  image: number;
  pages: number[];
  by: Provenance | null;
  // For an Image without a page: the run of Images that are skipped with it,
  // with both ends. The field is set only when the run has more than one Image.
  skipped?: { from: number; to: number };
}

// The pages of a Volume, as the Scan viewer and the Volumes tab show them. They
// give the pages on each Image and the known state of the numbering.
export interface VolumePages {
  images: ImagePages[];
  numbering: PageNumbering;
}

// The known state of the page numbers of a Volume. 'counted': no page is read
// or set, and the count uses the usual numbering of the Book. 'read': some
// pages are read or set. 'checked': a person marked all pages as checked.
// 'none': a person marked the Volume as having no page numbers. Both marks lock
// the numbers.
export type PageNumbering = 'counted' | 'read' | 'checked' | 'none';

// A mark that a person puts on the page numbers of a Volume.
export type PageMark = 'checked' | 'none';
