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

export type PageMark = 'checked' | 'none';
