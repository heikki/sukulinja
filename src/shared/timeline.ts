// The Timeline of the Photos (ADR-0047). All Photos of a dataset are in one
// order. A dated Photo is always in the order of its date. A Photo with no date
// can be anywhere, so the person puts it between two dated Photos with a drag.
//
// Two dates have an order only when they do not overlap. "1947" comes before
// "1956". "ABT 1950" and "BET 1945 AND 1955" overlap, so the person can put
// them in either order. A date that dateSpan cannot read counts as no date.

import { dateSpan } from './dates';

export interface OnTimeline {
  id: number;
  date: string | null;
}

// The span of a date, or null for no date that the app can read. The span of
// "BEF 1950" starts at -Infinity, so no date comes before it.
function spanOf(item: OnTimeline) {
  return item.date === null ? null : dateSpan(item.date);
}

// The places where the Photo can go, as the first and the last index in the
// order without the Photo. A dated Photo comes after each dated Photo that
// ends before it starts. It comes before each dated Photo that starts after
// it ends. A Photo with no date can go anywhere. When the order already breaks
// the rule, `last` can be smaller than `first`.
export function placesFor(others: OnTimeline[], date: string | null) {
  const span = date === null ? null : dateSpan(date);
  let first = 0;
  let last = others.length;
  if (span === null) return { first, last };
  others.forEach((other, i) => {
    const at = spanOf(other);
    if (at === null) return;
    if (at[1] < span[0]) first = Math.max(first, i + 1);
    if (span[1] < at[0]) last = Math.min(last, i);
  });
  return { first, last };
}

function without(order: OnTimeline[], id: number) {
  return order.filter((item) => item.id !== id);
}

// True when the Photo can go to the index `to` in the order without it.
export function canMove(order: OnTimeline[], id: number, to: number) {
  const item = order.find((o) => o.id === id);
  if (item === undefined) return false;
  const others = without(order, id);
  const { first, last } = placesFor(others, item.date);
  return to >= first && to <= last && to <= others.length;
}

// The ids in their new order, after the Photo gets the date. The Photo stays
// where it is when the date allows it. Else it goes to the nearest place that
// the date allows. When the order already breaks the rule, it goes to the
// first place.
export function placeByDate(
  order: OnTimeline[],
  id: number,
  date: string | null
) {
  const at = order.findIndex((o) => o.id === id);
  if (at < 0) return order.map((o) => o.id);
  const others = without(order, id);
  const { first, last } = placesFor(others, date);
  const to = Math.max(first, Math.min(at, last));
  const ids = others.map((o) => o.id);
  ids.splice(to, 0, id);
  return ids;
}

// For each id, the ids that a sequence puts right after it, and the number
// of ids that a sequence puts right before it. A pair counts one time.
function linksOf(ids: number[], sequences: number[][]) {
  const after = new Map<number, Set<number>>(ids.map((id) => [id, new Set()]));
  const before = new Map<number, number>(ids.map((id) => [id, 0]));
  for (const seq of sequences) {
    seq.slice(1).forEach((b, i) => {
      const next = after.get(seq[i]!);
      if (next === undefined || next.has(b) || !before.has(b)) return;
      next.add(b);
      before.set(b, before.get(b)! + 1);
    });
  }
  return { after, before };
}

// The order of the ids that keeps each sequence, as far as the sequences
// agree. Among the ids that can come next, the first in `ids` comes first. When
// the sequences disagree, the first id that is left comes next.
function merged(ids: number[], sequences: number[][]) {
  const { after, before } = linksOf(ids, sequences);
  const left = [...ids];
  const order: number[] = [];
  while (left.length > 0) {
    const free = left.findIndex((id) => before.get(id) === 0);
    const id = left.splice(Math.max(free, 0), 1)[0]!;
    order.push(id);
    for (const b of after.get(id)!) before.set(b, before.get(b)! - 1);
  }
  return order;
}

// The ids in the order of a new Timeline, for an import. GEDCOM keeps no
// Timeline. But the export writes the links of each holder in its order. So
// the import guesses the Timeline from the `sequences` of links. Then the
// dated Photos change places among themselves, so that they are in the order
// of the first day of their date. The Photos with no date keep their places.
export function timelineOf(rows: OnTimeline[], sequences: number[][]) {
  const order = merged(
    rows.map((r) => r.id),
    sequences
  );
  const start = new Map(
    rows.flatMap((r) => {
      const span = spanOf(r);
      return span === null ? [] : [[r.id, span[0]] as const];
    })
  );
  const dated = order
    .filter((id) => start.has(id))
    .sort((a, b) => start.get(a)! - start.get(b)!);
  let next = 0;
  return order.map((id) => (start.has(id) ? dated[next++]! : id));
}
