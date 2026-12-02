// The page numbering of a Volume (ADR-0031, ADR-0032). The module uses the Page
// pins and the kind of the Book. It finds the Image of a page, and the pages on
// an Image. Both use the same count. Thus the page that an Image shows is the
// page that the estimates put there.
//
// With Page pins, the module counts a page in each Page run that reaches it
// (runs.ts). It leaves out the Images without a page (unnumbered.ts). Between
// two pins, it places pages in proportion. This spreads unnumbered or inserted
// leaves over the gap. Outside two pins, it counts from the nearest pin at the
// pace of that pin. The pages on an Image are the pages that the count places
// on it. Sometimes there are more Images than pages between two pins. Then an
// Image with no page shows the pages before it.
//
// Without Page pins, the module counts from the first Image of the Book. A
// rippikirja has one number on each spread. A lastenkirja has two. A cited
// rippikirja page that does not fit the Volume at one number on each spread is
// counted at two. This is only a guess for one cited page past the end. It does
// not change the numbering of the Volume. Thus the Images of a rippikirja still
// show one page on each spread.

import type {
  BookKind,
  ImagePages,
  PageMark,
  PageNumbering as Known,
  Provenance
} from '@/common/types';

import { runsOf } from './runs';
import type { PageRun } from './runs';
import { skipping } from './unnumbered';

export { pageClash, SAME_PAGE_IMAGES } from './runs';
export { joiningSkips, runOf, skippedRuns, splitSkips } from './unnumbered';
export type { SkippedRun } from './unnumbered';

// The data of a Page pin for the count. `pages` holds one page number for a
// spread, or two numbers for two pages. An empty `pages` marks an Image without
// a page. Two such pins skip the Images between them, unless one of them is
// `alone` (unnumbered.ts). A missing `by` means that a person set the pin by
// hand.
export interface NumberedPin {
  image: number;
  pages: number[];
  by?: Provenance;
  alone?: boolean;
}

export interface PagePlace {
  image: number;
}

export type Placing =
  // The count from the Page pins. Each run that reaches the page gives one
  // place. When no run reaches it, `places` is empty.
  | { from: 'pins'; places: PagePlace[] }
  // The count from the first Image of the Volume, without Page pins. `image` is
  // null after the end of the Volume.
  | { from: 'numbering'; image: number | null };

export interface PageNumbering {
  place: (page: number) => Placing;
  // The pages on each Image, with the same count as `place`. An Image with a
  // pin shows the pages of the pin, with `by` of the pin. Other Images show
  // counted pages, with `by` null. An Image without a page, or an Image that
  // two such pins skip, has no pages and gives its run.
  pages: () => ImagePages[];
  // The pages that a new Page pin of `page` gives an Image. When the Volume has
  // one number on each page, the result is the page and the next page. The pins
  // tell this. Without pins, only a lastenkirja has one number on each page.
  pinPages: (page: number) => number[];
}

interface Pace {
  image: number;
  first: number;
  pagesPerImage: number;
}

const BY_SPREAD: Pace = { image: 1, first: 1, pagesPerImage: 1 };
const BY_PAGE: Pace = { image: 1, first: 0, pagesPerImage: 2 };

function imageFor(n: Pace, page: number) {
  return n.image + Math.floor((page - n.first) / n.pagesPerImage);
}

// Counts from the first Image of the Book. The count uses one number on each
// spread. A lastenkirja uses two, and so does a page that does not fit the
// Volume at one number.
function numberedImage(kind: BookKind | null, page: number, images: number) {
  const spread = imageFor(BY_SPREAD, page);
  return kind === 'lasten' || spread > images
    ? imageFor(BY_PAGE, page)
    : spread;
}

// The pages on an Image of a Volume without Page pins: two for a lastenkirja,
// one for other Books.
function numberedPages(kind: BookKind | null, image: number) {
  return kind === 'lasten'
    ? [2 * image - 2, 2 * image - 1].filter((p) => p > 0)
    : [image];
}

function paces(pins: NumberedPin[]): Pace[] {
  return pins
    .filter((a) => a.pages.length > 0)
    .map((a) => ({
      image: a.image,
      first: Math.min(...a.pages),
      pagesPerImage: a.pages.length
    }))
    .sort((a, b) => a.first - b.first);
}

// Between two Page pins, the function places a page in proportion. Outside
// them, it counts from the nearest pin. Page pins out of Image order are only a
// start for a count. Such a pin is usually a misread page.
function countedImage(numbered: Pace[], page: number) {
  const lo = numbered.filter((n) => n.first <= page).at(-1);
  const hi = numbered.find((n) => n.first > page);
  if (lo === undefined || hi === undefined) {
    const only = lo ?? hi;
    return only === undefined ? null : imageFor(only, page);
  }
  if (page < lo.first + lo.pagesPerImage) return lo.image;
  if (hi.image > lo.image) {
    const share = (page - lo.first) / (hi.first - lo.first);
    return lo.image + Math.floor(share * (hi.image - lo.image));
  }
  return imageFor(page - lo.first <= hi.first - page ? lo : hi, page);
}

// Counts one run. The result gives the Image of a page, if the run reaches the
// page. An aside that gives the page as cited also places it. The result also
// gives the pages on each Image of the run.
function countedRun(run: PageRun) {
  const numbered = paces(run.pins);
  function place(page: number) {
    const aside = run.asides.find((a) => a.pages.includes(page));
    const image = aside?.image ?? countedImage(numbered, page);
    return image !== null && image >= run.from && image <= run.to
      ? image
      : null;
  }
  function pages() {
    const firsts = run.pins.map((p) => Math.min(...p.pages));
    const lowest = Math.max(1, Math.min(...firsts) - 2 * run.to);
    const highest = Math.max(...firsts) + 2 * run.to + 1;
    const placed = new Map<number, number[]>();
    const wanted = [
      ...Array.from({ length: highest - lowest + 1 }, (_, i) => lowest + i),
      ...run.asides.flatMap((a) => a.pages)
    ];
    for (const page of new Set(wanted)) {
      const image = place(page);
      if (image !== null) {
        placed.set(image, [...(placed.get(image) ?? []), page]);
      }
    }
    const shown: ImagePages[] = [];
    for (let image = run.from; image <= run.to; image += 1) {
      const pin = [...run.pins, ...run.asides].find((p) => p.image === image);
      const counted = placed.get(image);
      if (pin !== undefined) {
        shown.push({ image, pages: pin.pages, by: pin.by ?? 'hand' });
      } else if (counted !== undefined) {
        shown.push({
          image,
          pages: counted.toSorted((a, b) => a - b),
          by: null
        });
      } else if (shown.length > 0) {
        shown.push({ image, pages: shown.at(-1)!.pages, by: null });
      }
    }
    // Images before the first placed page show the first page.
    const head = shown[0];
    if (head === undefined) return shown;
    const before = Array.from({ length: head.image - run.from }, (_, i) => ({
      image: run.from + i,
      pages: head.pages,
      by: null
    }));
    return [...before, ...shown];
  }
  return { place, pages };
}

// The numbering of a Volume. `images` is the number of Images. `pins` are the
// Page pins of the shown filming. `kind` is the kind of the Book.
export function pageNumbering(
  pins: NumberedPin[],
  images: number,
  kind: BookKind | null
): PageNumbering {
  const s = skipping(pins, images);
  const runs = runsOf(s.pins, s.images).map(countedRun);
  // An Image between the two ends of a skipped run has no pin of its own. The
  // count marks it as skipped.
  const skipped: ImagePages[] = s.runs.flatMap((run) =>
    Array.from({ length: run.to - run.from + 1 }, (_, i) => {
      const image = run.from + i;
      const pin = pins.find((p) => p.image === image && p.pages.length === 0);
      const end = image === run.from || image === run.to;
      return {
        image,
        pages: [],
        by: pin === undefined || !end ? null : (pin.by ?? 'hand'),
        ...(run.to > run.from ? { skipped: { ...run } } : {})
      };
    })
  );

  function place(page: number): Placing {
    if (runs.length === 0) {
      const at = numberedImage(kind, page, s.images);
      return {
        from: 'numbering',
        image: at < 1 || at > s.images ? null : s.image(at)
      };
    }
    return {
      from: 'pins',
      places: runs.flatMap((run) => {
        const at = run.place(page);
        return at === null ? [] : [{ image: s.image(at) }];
      })
    };
  }

  function pages() {
    const counted =
      runs.length === 0
        ? Array.from({ length: s.images }, (_, i) => ({
            image: i + 1,
            pages: numberedPages(kind, i + 1),
            by: null
          }))
        : runs.flatMap((run) => run.pages());
    // Runs can overlap between their pins. An Image in the overlap shows the
    // earlier run.
    const seen = new Set<number>();
    const shown = counted.filter((p) => {
      if (seen.has(p.image)) return false;
      seen.add(p.image);
      return true;
    });
    return [
      ...shown.map((p) => ({ ...p, image: s.image(p.image) })),
      ...skipped
    ].toSorted((a, b) => a.image - b.image);
  }

  function pinPages(page: number) {
    const numbered = s.pins;
    const twoPages =
      numbered.length > 0
        ? numbered.some((p) => p.pages.length === 2)
        : kind === 'lasten';
    return twoPages ? [page, page + 1] : [page];
  }

  return { place, pages, pinPages };
}

// Counts the Images of a Volume with read or set pages. It also counts the
// Images that a person set by hand. A page survey removes those.
export function pageCounts(images: ImagePages[]) {
  return {
    pinned: images.filter((p) => p.by !== null).length,
    byHand: images.filter((p) => p.by === 'hand').length
  };
}

// The known state of the page numbers of a Volume. A mark wins. Otherwise the
// state tells whether some pages are read or set.
export function numberingOf(
  mark: PageMark | undefined,
  pinned: boolean
): Known {
  if (mark !== undefined) return mark;
  return pinned ? 'read' : 'counted';
}

// True when the page numbers of the Volume are locked. They are locked when a
// person marked them checked or none. Nothing changes them until a person
// removes the mark.
export function isLocked(numbering: Known) {
  return numbering === 'checked' || numbering === 'none';
}

// The reason for a refused change to locked page numbers, by mark.
export const LOCKED: Record<PageMark, string> = {
  checked:
    'The page numbers of this Volume are marked checked. Unmark them to change them.',
  none: 'This Volume is marked as having no page numbers. Unmark it to change them.'
};

// The Images of a Volume with the mark 'none'. No Image has a page.
export function unnumbered(images: number): ImagePages[] {
  return Array.from({ length: images }, (_, i) => ({
    image: i + 1,
    pages: [],
    by: null
  }));
}
