// The pure core of the Transition. It gets the previous and next Hourglass
// chart and the Relayout kind. For every box and edge, it decides on a slide
// (Move), a fade in (Enter) or a fade out as a Ghost (Leave). For each slider,
// it gives the start and end in screen space. It knows *what* moves, but never
// *when* (the Schedule). It never touches the DOM (apply.ts).
//
// FLIP runs at two moments with two viewports. captureFirst records the old
// screen positions through the *old* viewport before the layout changes.
// planTransition pairs them with the settled new layout through the *new*
// viewport.
//
// The pairs are one-to-one between instances. Each item has a unique `key` for
// each instance (the path). A *match key* groups the candidates. A Generation
// Relayout keeps the same Root, so the match key is the key itself. A Root
// Relayout re-roots, so it uses personId or baseKey, which do not change across
// a relayout. A group can hold many instances on each side (pedigree collapse,
// or one person in two roles). So each instance pairs with its nearest match on
// the screen. The others enter or leave.

import type { Box, DrawnLine, EmitOutput, LineKind, Point } from '../emit';

// Root is a change of Root (a re-root, with a match by personId or baseKey).
// Generation is a change of levels (the same Root, with a match by unique key).
export type RelayoutKind = 'root' | 'generation';

// Maps a chart-local point to a screen pixel under the *current* viewport (pan,
// extents and scale). It returns null before the viewport can map it.
export type ToScreen = (p: Point) => Point | null;

// The footprint of a card on the screen, in screen pixels.
interface CardSize {
  width: number;
  height: number;
}

// The old screen positions from before the relayout, by instance key, with
// their chart. The positions of an edge are its points.
export interface FirstScreen {
  chart: EmitOutput;
  boxes: Map<string, Point>;
  edges: Map<string, Point[]>;
}

// A surviving box: its new unique key (to find the element), and the start (old
// screen) and end (new screen) of its slide.
export interface BoxMove {
  key: string;
  from: Point;
  to: Point;
}

// A surviving edge: its new unique key and kind, the new chart-local points
// (the slide target), and the old → new screen position of each point.
export interface EdgeMove {
  key: string;
  kind: LineKind;
  local: Point[];
  from: Point[];
  to: Point[];
}

export interface MovePlan {
  boxes: BoxMove[];
  edges: EdgeMove[];
}

// The instance keys of the boxes and edges of the next chart that fade in.
export interface EnterPlan {
  boxKeys: Set<string>;
  edgeKeys: Set<string>;
}

// The boxes and edges of the previous chart that fade out as Ghosts, with their
// old chart-local geometry.
export interface LeavePlan {
  boxes: Box[];
  edges: DrawnLine[];
}

// Every item is in exactly one phase. An item of the next chart moves (with an
// old → new pair) or enters. An item of the previous chart moves or leaves.
export interface TransitionPlan {
  move: MovePlan;
  enter: EnterPlan;
  leave: LeavePlan;
  // The old key → new key of every sliding survivor. So the state of an old
  // instance (a running Enter fade) can follow it across the relayout.
  pairs: { boxes: Map<string, string>; edges: Map<string, string> };
}

// FLIP "First": records every card and edge endpoint on the screen, in screen
// space, through the old viewport before the layout changes.
export function captureFirst(
  prev: EmitOutput,
  toScreen: ToScreen
): FirstScreen {
  const boxes = new Map<string, Point>();
  for (const b of prev.boxes) {
    const s = toScreen(b.pos);
    if (s !== null) boxes.set(b.key, s);
  }
  const edges = new Map<string, Point[]>();
  for (const l of prev.lines) {
    const s = pointsToScreen(l.points, toScreen);
    if (s !== null) edges.set(l.key, s);
  }
  return { chart: prev, boxes, edges };
}

// The data for the read of the new layout: the Relayout kind, the chart→screen
// mapping under the settled (new) viewport, and the card size on the screen.
interface PlanContext {
  kind: RelayoutKind;
  toScreen: ToScreen;
  card: CardSize;
  // The move of the viewport itself on the screen (a Nudge), the same for every
  // card. The travel rank does not include it. So the far traveller is measured
  // in the frame of the chart, as when the Pin held a card in place.
  camera?: Point;
}

// FLIP "Last": pairs the settled new layout with the recorded old positions,
// and puts every item into Move, Enter or Leave.
export function planTransition(
  first: FirstScreen,
  next: EmitOutput,
  { kind, toScreen, card, camera = { x: 0, y: 0 } }: PlanContext
): TransitionPlan {
  const byKey = kind === 'generation';
  const prev = first.chart;

  const boxTo = screenMap(next.boxes, (b) => toScreen(b.pos));
  const boxPairs = pairNearest(
    prev.boxes.filter((b) => first.boxes.has(b.key)),
    next.boxes.filter((b) => boxTo.has(b.key)),
    (b) => (byKey ? b.key : `p${b.personId}`),
    (o, n) => dist(first.boxes.get(o.key)!, boxTo.get(n.key)!, camera)
  );
  const motion = { from: first.boxes, to: boxTo, card, camera };
  for (const k of collisions(boxPairs, motion)) {
    boxPairs.delete(k);
  }

  const edgeTo = screenMap(next.lines, (l) =>
    pointsToScreen(l.points, toScreen)
  );
  const edgePairs = pairNearest(
    prev.lines.filter((l) => first.edges.has(l.key)),
    next.lines.filter((l) => edgeTo.has(l.key)),
    (l) => (byKey ? l.key : l.baseKey),
    (o, n) => {
      if (!connected(o, n, boxPairs)) return null;
      const a = first.edges.get(o.key)!;
      const b = edgeTo.get(n.key)!;
      // Points slide in pairs, so the shapes must match point for point.
      if (a.length !== b.length) return null;
      return a.reduce((sum, p, i) => sum + dist(p, b[i]!, camera), 0);
    }
  );

  const nextBoxes = new Map(next.boxes.map((b) => [b.key, b]));
  const nextLines = new Map(next.lines.map((l) => [l.key, l]));
  const movedBoxes = new Set(boxPairs.values());
  const movedEdges = new Set(edgePairs.values());
  return {
    move: {
      boxes: [...boxPairs].map(([o, n]) => ({
        key: n,
        from: first.boxes.get(o)!,
        to: boxTo.get(n)!
      })),
      edges: [...edgePairs].map(([o, n]) => {
        const l = nextLines.get(n)!;
        return {
          key: n,
          kind: l.kind,
          local: l.points,
          from: first.edges.get(o)!,
          to: edgeTo.get(n)!
        };
      })
    },
    enter: {
      boxKeys: new Set([...nextBoxes.keys()].filter((k) => !movedBoxes.has(k))),
      edgeKeys: new Set([...nextLines.keys()].filter((k) => !movedEdges.has(k)))
    },
    leave: {
      boxes: prev.boxes.filter((b) => !boxPairs.has(b.key)),
      edges: prev.lines.filter((l) => !edgePairs.has(l.key))
    },
    pairs: { boxes: boxPairs, edges: edgePairs }
  };
}

// Every item of a first paint fades in.
export function enterAll(chart: EmitOutput): EnterPlan {
  return {
    boxKeys: new Set(chart.boxes.map((b) => b.key)),
    edgeKeys: new Set(chart.lines.map((l) => l.key))
  };
}

// An edge slides only with its boxes. The pair of its old and new instance must
// map each old attached box to a new attached box. Else the slide would leave
// it hanging from a card that fades.
function connected(
  o: DrawnLine,
  n: DrawnLine,
  boxPairs: ReadonlyMap<string, string>
) {
  return (
    o.attach.length === n.attach.length &&
    o.attach.every((k) => n.attach.includes(boxPairs.get(k) ?? ''))
  );
}

function pointsToScreen(points: Point[], toScreen: ToScreen) {
  const out: Point[] = [];
  for (const p of points) {
    const s = toScreen(p);
    if (s === null) return null;
    out.push(s);
  }
  return out;
}

// The slide distance of a → b, without the shift of the camera.
function dist(a: Point, b: Point, camera: Point) {
  return Math.hypot(a.x - b.x + camera.x, a.y - b.y + camera.y);
}

function screenMap<T extends { key: string }, S>(
  items: T[],
  toScreen: (item: T) => S | null
) {
  const out = new Map<string, S>();
  for (const item of items) {
    const s = toScreen(item);
    if (s !== null) out.set(item.key, s);
  }
  return out;
}

// One-to-one pairs in each match-key group, nearest first. `cost` returns null
// for a forbidden pair. Almost every group has a single instance on each side.
// The greedy sort matters only for the few groups that repeat.
function pairNearest<T extends { key: string }>(
  olds: T[],
  news: T[],
  matchKey: (item: T) => string,
  cost: (o: T, n: T) => number | null
) {
  const groups = new Map<string, { olds: T[]; news: T[] }>();
  for (const o of olds) groupOf(groups, matchKey(o)).olds.push(o);
  for (const n of news) groupOf(groups, matchKey(n)).news.push(n);
  const pairs = new Map<string, string>();
  for (const g of groups.values()) {
    const candidates: Array<{ o: T; n: T; c: number }> = [];
    for (const o of g.olds) {
      for (const n of g.news) {
        const c = cost(o, n);
        if (c !== null) candidates.push({ o, n, c });
      }
    }
    candidates.sort((a, b) => a.c - b.c);
    const taken = new Set<string>();
    for (const { o, n } of candidates) {
      if (pairs.has(o.key) || taken.has(n.key)) continue;
      pairs.set(o.key, n.key);
      taken.add(n.key);
    }
  }
  return pairs;
}

function groupOf<T>(groups: Map<string, { olds: T[]; news: T[] }>, k: string) {
  let g = groups.get(k);
  if (g === undefined) {
    g = { olds: [], news: [] };
    groups.set(k, g);
  }
  return g;
}

// The survivors with a slide through the card of another survivor. All slides
// share one easing. So the separation of two cards moves on a straight line
// from its old value to its new value. They collide when that line enters the
// zone where the cards overlap. The farthest travellers come first, measured
// against the camera. Each one that still collides with a remaining slider is
// dropped, and its old key returned. So the long jumps fade out and in, and the
// short local slides continue.
interface Motion {
  from: Map<string, Point>;
  to: Map<string, Point>;
  card: CardSize;
  camera: Point;
}

function collisions(pairs: Map<string, string>, motion: Motion) {
  const { from, to, card, camera } = motion;
  const sliders = [...pairs].map(([o, n]) => {
    const a = from.get(o)!;
    const b = to.get(n)!;
    return { key: o, from: a, delta: { x: b.x - a.x, y: b.y - a.y } };
  });
  // Ranks the travel in the frame of the camera, because a Nudge shifts every
  // card the same.
  function travel(s: { delta: Point }) {
    return Math.hypot(s.delta.x - camera.x, s.delta.y - camera.y);
  }
  sliders.sort((p, q) => travel(q) - travel(p));
  const dropped = new Set<string>();
  for (const p of sliders) {
    const hit = sliders.some(
      (q) =>
        q !== p &&
        !dropped.has(q.key) &&
        passesThrough(
          { x: q.from.x - p.from.x, y: q.from.y - p.from.y },
          { x: q.delta.x - p.delta.x, y: q.delta.y - p.delta.y },
          card
        )
    );
    if (hit) dropped.add(p.key);
  }
  return dropped;
}

// True when the separation `start + s·step` (s ∈ [0, 1]) enters the open
// overlap zone |x| < width, |y| < height.
function passesThrough(start: Point, step: Point, card: CardSize) {
  const x = overlapSpan(start.x, step.x, card.width);
  const y = overlapSpan(start.y, step.y, card.height);
  if (x === null || y === null) return false;
  return Math.max(x.lo, y.lo, 0) < Math.min(x.hi, y.hi, 1);
}

// The span of s where |start + s·step| < reach.
function overlapSpan(start: number, step: number, reach: number) {
  if (step === 0) {
    return Math.abs(start) < reach ? { lo: -Infinity, hi: Infinity } : null;
  }
  const a = (-reach - start) / step;
  const b = (reach - start) / step;
  return { lo: Math.min(a, b), hi: Math.max(a, b) };
}
