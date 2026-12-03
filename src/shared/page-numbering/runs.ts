// A Volume can start its numbering again in the middle. For example, each part
// of one book can start from page 1. Thus the same page number can be on Images
// far apart. In Image order, a run continues while the numbers go up. A new run
// starts where the numbers go back. Most Volumes have one run, which is all the
// pins in order.
//
// Sometimes a pin number goes back, but the next pin continues the run at its
// pace. If the run fits the next pin better than a new run would, the pin is an
// aside, not a new run. An aside is a Conversion of a page that MyHeritage
// misread. The pin gives the number as cited. An aside places only that page.

import type { Provenance } from '@/shared/types';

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

// The maximum distance in Images between two Page pins of one page. Within this
// distance, the two pins are one page with two pins, and the later pin moves
// it. At a larger distance, the second pin is a page of another run.
export const SAME_PAGE_IMAGES = 10;

export interface PageRun<P extends NumberedPin = NumberedPin> {
  pins: P[];
  asides: P[];
  // The Images that the run can reach. The range starts after the previous run
  // and stops before the next run.
  from: number;
  to: number;
}

function first(pin: NumberedPin) {
  return Math.min(...pin.pages);
}

// The pace of the run in pages on each Image. It is one number on each spread,
// unless the pins show another pace.
function pace(run: NumberedPin[]) {
  const [a, b] = [run[0]!, run.at(-1)!];
  if (a === b) return a.pages.length;
  return (first(b) - first(a)) / (b.image - a.image);
}

function expected(from: NumberedPin, perImage: number, pin: NumberedPin) {
  return first(from) + (pin.image - from.image) * perImage;
}

// True when `next` continues `run` past `pin` better than a new run from `pin`
// would reach `next`.
function carriesOn(run: NumberedPin[], pin: NumberedPin, next: NumberedPin) {
  const perImage = pace(run);
  const old = Math.abs(first(next) - expected(run.at(-1)!, perImage, next));
  const fresh = Math.abs(first(next) - expected(pin, perImage, next));
  return first(next) >= first(run.at(-1)!) && old < fresh;
}

function numbered<P extends NumberedPin>(pins: P[]) {
  return pins
    .filter((p) => p.pages.length > 0)
    .toSorted((a, b) => a.image - b.image);
}

export function runsOf<P extends NumberedPin>(
  pins: P[],
  images: number
): Array<PageRun<P>> {
  const list = numbered(pins);
  const runs: Array<Pick<PageRun<P>, 'pins' | 'asides'>> = [];
  for (const [i, pin] of list.entries()) {
    const run = runs.at(-1);
    const last = run?.pins.at(-1);
    const next = list[i + 1];
    if (run === undefined || last === undefined) {
      runs.push({ pins: [pin], asides: [] });
    } else if (first(pin) >= first(last)) {
      run.pins.push(pin);
    } else if (next !== undefined && carriesOn(run.pins, pin, next)) {
      run.asides.push(pin);
    } else {
      runs.push({ pins: [pin], asides: [] });
    }
  }
  return runs.map((run, i) => ({
    ...run,
    from: i === 0 ? 1 : runs[i - 1]!.pins.at(-1)!.image + 1,
    to: i === runs.length - 1 ? images : runs[i + 1]!.pins[0]!.image - 1
  }));
}

// True when two Page pins pin the same thing, so the newer pin replaces the
// other. This is the case on the same Image. It is also the case for the same
// page when the pins are near enough to be in one run.
export function pageClash(pin: NumberedPin) {
  return (p: NumberedPin) =>
    p.image === pin.image ||
    (Math.abs(p.image - pin.image) <= SAME_PAGE_IMAGES &&
      p.pages.some((n) => pin.pages.includes(n)));
}
