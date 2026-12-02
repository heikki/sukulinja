// A page survey of a Volume (ADR-0032). The vision model reads the Page numbers
// on as few Images as possible.
//
// First, the survey reads Images across the Volume, at most OPENING_GAP apart.
// Then it looks at each two neighbouring readings. If they do not agree with
// the pace of the book, it reads the Image halfway between them. The pace is
// one number on each Image for a spread, or two for pages. The survey continues
// until every two neighbouring readings agree, or no Image is left between
// them. Thus it finds the exact Image of a missing or inserted leaf, or of a
// new start of the numbering. Each reading then becomes a Page pin from the
// vision model. Such a pin never replaces a hand pin. The pins count every
// estimate in the Volume.
//
// The survey covers the whole Volume. When it gets the cited pages of the
// references, it first closes in on the differences that could move a cited
// page. Thus, if it runs out of readings, the open differences are where no
// page is cited. It reads up to READ_AT_ONCE Images at a time.
//
// The survey reads each Image at its top left corner. There it finds one
// number: the number of the spread, or of the left page. The steps between the
// readings tell which one it is (paceOf).
//
// An Image can have another numbering, for example the printed numbers of a
// form in the other corner. The model can give either number or both. The
// survey takes the numbers that agree with the neighbours. A reading that
// agrees with neither neighbour, when the neighbours agree with each other, is
// a misreading. The survey leaves it out. The survey also pins no reading that
// agrees with no neighbour, for example a misread digit with no Image left
// beside it.
//
// The reader caches the readings (reader.ts). Thus a second survey, or a survey
// that reaches an Image that a search read, asks no new questions.

import type { PagesReading, Reader } from './reader';

// The maximum number of readings of a survey in one Volume.
export const MAX_SURVEY_READS = 50;
// The maximum gap in Images between the first readings. The first readings go
// from 5% to 95% of the Volume, after its covers and front matter.
const OPENING_GAP = 20;
// The number of Images to read at the same time.
const READ_AT_ONCE = 4;
// The offsets of the Images to try beside an unreadable Image, before the
// survey gives up at that location.
const BESIDE = [1, -1, 2, -2];

export interface PageReading {
  image: number;
  pages: number[];
}

export interface Survey {
  readings: PageReading[];
  // The number of questions, also the unreadable ones.
  reads: number;
  // True when every two neighbouring readings agree. It is false when the
  // survey used all its reads first, or read nothing.
  settled: boolean;
}

function first(r: PageReading) {
  return Math.min(...r.pages);
}

// True when `b` has the number that the pace of `a` gives it.
function agree(a: PageReading, b: PageReading) {
  const perImage = Math.max(a.pages.length, b.pages.length);
  return first(b) === first(a) + (b.image - a.image) * perImage;
}

// The possible readings of the numbers on an Image as the numbering of the
// book. A choice is all numbers, each number alone, or two consecutive numbers
// (a spread with numbered pages).
function choices(r: PageReading): PageReading[] {
  const sorted = r.pages.toSorted((a, b) => a - b);
  const pairs = sorted.flatMap((p, i) =>
    sorted[i + 1] === p + 1 ? [[p, p + 1]] : []
  );
  const all = [sorted, ...sorted.map((p) => [p]), ...pairs];
  const seen = new Set<string>();
  return all.flatMap((pages) => {
    const key = pages.join(',');
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ image: r.image, pages }];
  });
}

// The line of a choice: its pace, and the number that it would give Image 0.
// The readings of one numbering share a line, until a leaf is missing or the
// numbering starts again. The readings of another numbering drift away from it.
function lineOf(c: PageReading) {
  const pace = c.pages.length;
  return `${pace} ${first(c) - c.image * pace}`;
}

// The number of readings on each side of a reading that help to choose its
// line.
const NEAR = 4;

// The number of page numbers on each Image: 1 when the book numbers spreads, 2
// when it numbers pages. The top left corner gives only the number of the left
// page. Thus the steps between near readings tell the pace. The function takes
// the pace that most readings follow.
function paceOf(readings: PageReading[]) {
  const sorted = readings.toSorted((a, b) => a.image - b.image);
  let votes = 0;
  for (const [i, b] of sorted.slice(1).entries()) {
    const a = sorted[i]!;
    if (a.pages.length === 2 || b.pages.length === 2) votes += 1;
    const step = (first(b) - first(a)) / (b.image - a.image);
    if (step === 2) votes += 1;
    if (step === 1) votes -= 1;
  }
  return votes > 0 ? 2 : 1;
}

// The readings at the pace of the book. In a book with numbered pages, the
// function adds the right page after the left page.
function atPace(readings: PageReading[]) {
  if (paceOf(readings) === 1) return readings;
  return readings.map((r) =>
    r.pages.length === 1 ? { ...r, pages: [r.pages[0]!, r.pages[0]! + 1] } : r
  );
}

// The number that the pace of a reading gives `image`.
function onImage(r: PageReading, image: number) {
  return first(r) + (image - r.image) * r.pages.length;
}

// True when `read` is `p` with a misread digit. The cases are: lost leading
// digits, as 127 for 1127; a wrong digit that is not the last, as 915 for 215;
// or a digit read two times, as 2446 for 246.
//
// The same misreading in a run of Images agrees with itself. Without this
// check, it would look like a new start of the numbering. A wrong last digit
// can be a missing or inserted leaf, so the survey closes in on it instead. The
// check accepts lost digits only for four-digit numbers. A part of a book can
// end at page 100 or 200, and the next part can start at 1. This looks the same
// as a lost digit. At page 1000 or 2000 this almost never occurs.
const LONG_NUMBER = 1000;

function digitMisread(read: number, p: number) {
  const r = String(read);
  const q = String(p);
  if (p >= LONG_NUMBER && p > read) return p % 10 ** r.length === read;
  if (r.length === q.length) {
    const wrong = Array.from(r.matchAll(/\d/gu), (m) => m.index).filter(
      (k) => r[k] !== q[k]
    );
    return wrong.length === 1 && wrong[0] !== r.length - 1;
  }
  return (
    r.length === q.length + 1 &&
    Array.from(r.matchAll(/\d/gu), (m) => m.index).some(
      (k) => r[k] === r[k + 1] && r.slice(0, k) + r.slice(k + 1) === q
    )
  );
}

// Each reading in Image order, with misread digits put back. The function
// corrects a reading when two conditions are true. The reading is a misreading
// of the number that a near reading gives its Image. And more near readings are
// on the line of that near reading than on its own line. Two readings with the
// same misreading agree with each other. Without this correction, they would
// pull the readings around them to their line.
function withLeadingDigits(sorted: PageReading[]) {
  const lines = sorted.map(lineOf);
  return sorted.map((r, i) => {
    const read = first(r);
    const near = sorted.flatMap((n, k) =>
      Math.abs(k - i) <= NEAR ? [{ n, line: lines[k]! }] : []
    );
    function support(line: string) {
      return near.filter((x) => x.line === line).length;
    }
    const own = support(lines[i]!);
    const whole = near
      .filter(({ n, line }) => n !== r && support(line) > Math.max(own, 2))
      .map(({ n }) => onImage(n, r.image))
      .find((p) => digitMisread(read, p));
    return whole === undefined
      ? r
      : { ...r, pages: r.pages.map((p) => p - read + whole) };
  });
}

// Each reading in Image order, as the choice that shares its line with most
// near readings. When no choice does, the reading keeps all its numbers. The
// result leaves out the misreadings.
function settle(readings: PageReading[]) {
  const sorted = withLeadingDigits(
    atPace(readings).toSorted((a, b) => a.image - b.image)
  );
  const lines = sorted.map((r) => new Set(choices(r).map(lineOf)));
  const chosen = sorted.map((r, i) => {
    const near = lines.filter((_, k) => k !== i && Math.abs(k - i) <= NEAR);
    const scored = choices(r).map((c) => {
      const line = lineOf(c);
      return { c, score: near.filter((l) => l.has(line)).length };
    });
    const best = Math.max(...scored.map((x) => x.score));
    return best === 0 ? r : scored.find((x) => x.score === best)!.c;
  });
  return chosen.filter((r, i) => {
    const before = chosen[i - 1];
    const after = chosen[i + 1];
    if (before === undefined || after === undefined) return true;
    return agree(before, r) || agree(r, after) || !agree(before, after);
  });
}

// The readings that a neighbour agrees with. A reading that agrees with neither
// neighbour is a misreading, or a run of one Image, which is too short to pin.
// A reading with no neighbours stays.
function confirmed(readings: PageReading[]) {
  if (readings.length === 1) return readings;
  return readings.filter((r, i) => {
    const before = readings[i - 1];
    const after = readings[i + 1];
    return (
      (before !== undefined && agree(before, r)) ||
      (after !== undefined && agree(r, after))
    );
  });
}

// The first Images to read: evenly from 5% to 95% of the Volume, at most
// OPENING_GAP apart.
function openingImages(images: number) {
  const from = Math.max(1, Math.round(0.05 * images));
  const to = Math.max(from, Math.round(0.95 * images));
  const steps = Math.max(1, Math.ceil((to - from) / OPENING_GAP));
  return [
    ...new Set(
      Array.from({ length: steps + 1 }, (_, i) =>
        Math.round(from + ((to - from) * i) / steps)
      )
    )
  ];
}

// The untried Image nearest to halfway between `a` and `b`, or none.
function between(a: PageReading, b: PageReading, tried: Set<number>) {
  const mid = (a.image + b.image) / 2;
  const inner = Array.from(
    { length: b.image - a.image - 1 },
    (_, i) => a.image + 1 + i
  ).filter((n) => !tried.has(n));
  return inner.toSorted((x, y) => Math.abs(x - mid) - Math.abs(y - mid))[0];
}

// True when a cited page can be between the two readings. Without cited pages,
// any page can. It is also true when the numbering goes back between them.
function holdsCited(a: PageReading, b: PageReading, cited: number[] | null) {
  if (cited === null || first(b) < first(a)) return true;
  const last = Math.max(...b.pages);
  return cited.some((p) => p >= first(a) && p <= last);
}

// One Image to read between each two neighbouring readings that do not agree,
// while an untried Image is left there. The gaps where a cited page can be come
// first.
function gaps(
  readings: PageReading[],
  tried: Set<number>,
  cited: number[] | null
) {
  const sorted = settle(readings);
  const found = sorted.slice(1).flatMap((b, i) => {
    const a = sorted[i]!;
    const next = agree(a, b) ? undefined : between(a, b, tried);
    return next === undefined ? [] : [{ next, first: holdsCited(a, b, cited) }];
  });
  return [
    ...found.filter((g) => g.first),
    ...found.filter((g) => !g.first)
  ].map((g) => g.next);
}

// Runs `task` on `items`, with at most `limit` tasks at the same time.
async function inTurns<T>(
  items: T[],
  limit: number,
  task: (item: T) => Promise<void>
) {
  const queue = [...items];
  async function worker() {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) {
      // eslint-disable-next-line no-await-in-loop -- this worker's next in turn
      await task(item);
    }
  }
  await Promise.all(Array.from({ length: limit }, worker));
}

// Surveys the Volume. `cited` gives the pages that its references cite, which
// the survey closes in on first. It can be null.
export async function surveyVolume(
  reader: Pick<Reader, 'pageNumbers'>,
  volume: { volumeId: string; images: number },
  cited: number[] | null = null
): Promise<Survey> {
  const { volumeId, images } = volume;
  const readings: PageReading[] = [];
  const tried = new Set<number>();
  let reads = 0;

  // Reads the Image. If it is unreadable, the function reads an Image beside
  // it.
  async function readNear(image: number) {
    for (const d of [0, ...BESIDE]) {
      const at = image + d;
      if (at < 1 || at > images || tried.has(at)) continue;
      if (reads >= MAX_SURVEY_READS) return;
      tried.add(at);
      reads += 1;
      // eslint-disable-next-line no-await-in-loop -- beside it only if unreadable
      const reading: PagesReading = await reader.pageNumbers({
        volumeId,
        image: at
      });
      if (!('unreadable' in reading) && reading.pages.length > 0) {
        // A number of a spread that is written on both pages counts one time.
        const pages = [...new Set(reading.pages)];
        readings.push({ image: at, pages });
        return;
      }
    }
  }

  await inTurns(openingImages(images), READ_AT_ONCE, readNear);
  for (;;) {
    const next = gaps(readings, tried, cited);
    if (next.length === 0 || reads >= MAX_SURVEY_READS) break;
    // eslint-disable-next-line no-await-in-loop -- each round follows the last's readings
    await inTurns(next, READ_AT_ONCE, readNear);
  }
  const settled =
    readings.length > 0 && gaps(readings, tried, cited).length === 0;
  return {
    readings: confirmed(settle(readings)),
    reads,
    settled
  };
}
