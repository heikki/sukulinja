// Images without a page number. A Page pin with no pages marks such an Image,
// for example a cover, or a blank or inserted leaf. A person sets these pins by
// hand in the Scan viewer (ADR-0032).
//
// Two such pins with no other pin between them also skip every Image between
// them. Thus a person marks a long run of leaves without numbers at its two
// ends (Heikki, 2026-11-24). A pin with `alone` skips only its own Image.
//
// The page count leaves these Images out, as if they were not filmed. The count
// works on the other Images, numbered from 1. Then the module changes the
// result back to the Image numbers of the Volume.

import type { NumberedPin } from './index';

// A lone skip is a run of one Image.
export interface SkippedRun {
  from: number;
  to: number;
}

type Mark = 'skip' | 'alone' | 'page';

// The mark of an Image from its pins. `was` is the mark from the earlier pins.
// A skip wins over a page. A skip joins the next skip, unless every skip on the
// Image is `alone`.
function markOf(was: Mark | undefined, pin: NumberedPin): Mark {
  if (pin.pages.length > 0) return was ?? 'page';
  if (pin.alone === true) return was === 'skip' ? 'skip' : 'alone';
  return 'skip';
}

// The Images that the pins skip, as runs in Image order. Runs that touch become
// one run. An Image with a skip pin is skipped, whatever other pins it has.
export function skippedRuns(pins: NumberedPin[]): SkippedRun[] {
  const marks = new Map<number, Mark>();
  for (const p of pins) marks.set(p.image, markOf(marks.get(p.image), p));
  const runs: SkippedRun[] = [];
  // True when the last mark is a skip that the next skip joins.
  let joins = false;
  for (const [image, mark] of [...marks].toSorted(([a], [b]) => a - b)) {
    const last = runs.at(-1);
    if (mark === 'page') {
      joins = false;
    } else if (
      last !== undefined &&
      ((mark === 'skip' && joins) || last.to === image - 1)
    ) {
      last.to = image;
      joins = mark === 'skip';
    } else {
      runs.push({ from: image, to: image });
      joins = mark === 'skip';
    }
  }
  return runs;
}

export function runOf(pins: NumberedPin[], image: number) {
  return (
    skippedRuns(pins).find(
      (r) => r.to > r.from && r.from <= image && image <= r.to
    ) ?? null
  );
}

export function skipping<P extends NumberedPin>(pins: P[], images: number) {
  const runs = skippedRuns(pins);
  const skipped = runs.flatMap((r) =>
    Array.from({ length: r.to - r.from + 1 }, (_, i) => r.from + i)
  );
  const isSkipped = new Set(skipped);
  function counted(image: number) {
    return image - skipped.filter((s) => s < image).length;
  }
  return {
    skipped,
    runs,
    pins: pins
      .filter((p) => p.pages.length > 0 && !isSkipped.has(p.image))
      .map((p) => ({ ...p, image: counted(p.image) })),
    images: images - skipped.length,
    image(at: number) {
      let image = at;
      for (const s of skipped) if (s <= image) image += 1;
      return image;
    }
  };
}

// A person can set a page on an Image in a skipped run. This splits the run.
// The function gives the Images that need a pin with no pages, so that the rest
// of the run stays skipped. These are the Images on each side of it, in the
// run, that have no pin of their own.
export function splitSkips(pins: NumberedPin[], image: number) {
  const run = runOf(pins, image);
  if (run === null) return [];
  return [image - 1, image + 1].filter(
    (i) => i >= run.from && i <= run.to && !pins.some((p) => p.image === i)
  );
}
