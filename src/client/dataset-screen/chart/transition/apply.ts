// The impure edge of the Transition. It runs a MovePlan on the live DOM. Each
// card and edge endpoint slides from its old position to its new position with
// the duration and easing of the Move. This layer is thin, so the Planner stays
// pure. It only queries elements and starts animations.

import type { LineKind, Point } from '@/client/dataset-screen/chart/build/emit';
import { edgePath } from '@/client/dataset-screen/chart/connectors';
import { card } from '@/client/dataset-screen/chart/renderer';

import type { MovePlan } from './planner';
import type { PhaseTiming } from './schedule';

// A card or edge that moved less than half a pixel did not really move. So it
// does not animate, and does not paint behind the stationary cards.
const MOVE_EPS = 0.5;
// Below this value, the zoom did not change. So the slide stays a pure
// translate, and a card that does not move is skipped.
const SCALE_EPS = 1e-3;

function moved(ox: number, oy: number) {
  return Math.hypot(ox, oy) >= MOVE_EPS;
}

// A back or forward step can restore a different zoom. So the size of each card
// eases from the old scale to the new scale during its slide. The origin of the
// <g> of the card is its top-left. So the scale is about its centre (boxW/2,
// boxH/2), which keeps the centre fixed. The translate already moves the
// centre. Edges are points, so the slide of their endpoints already follows the
// zoom. Only boxes have an extent that must scale.
function scaleAboutCentre(k: number) {
  const cx = card.boxW / 2;
  const cy = card.boxH / 2;
  return `translate(${cx}px, ${cy}px) scale(${k}) translate(${-cx}px, ${-cy}px)`;
}

function cardKeyframes(ox: number, oy: number, k: number, scales: boolean) {
  // Steps with only a pan keep the translate-only keyframes. When the zoom
  // changes, both ends have the centre-pivot scale. So WAAPI interpolates the
  // transform components, and does not use matrix decomposition.
  if (!scales) {
    return [
      { transform: `translate(${ox}px, ${oy}px)` },
      { transform: 'translate(0px, 0px)' }
    ];
  }
  return [
    { transform: `translate(${ox}px, ${oy}px) ${scaleAboutCentre(k)}` },
    { transform: `translate(0px, 0px) ${scaleAboutCentre(1)}` }
  ];
}

// Indexes the live (non-ghost) elements by their key attribute in one DOM pass.
// So each mover finds its target in O(1), without a query for each item. The
// :not(.ghost) selector removes a leaving card from an earlier relayout. Such a
// card can share a key with a live mover (for example, gen 4→5→4) while its
// fade still runs.
function liveElements(root: ParentNode, selector: string, attr: string) {
  const map = new Map<string, Element>();
  root.querySelectorAll(selector).forEach((el) => {
    const key = el.getAttribute(attr);
    if (key !== null) map.set(key, el);
  });
  return map;
}

interface MoveCtx {
  root: ParentNode;
  // The new (settled) viewport scale. fromScale is the scale at the capture.
  // They are different only when a back or forward step restored a different
  // zoom.
  scale: number;
  fromScale: number;
  timing: PhaseTiming;
}

export interface ApplyResult {
  // The animations of the Move, so the controller can watch their end.
  anims: Animation[];
  // The keys of the sliding cards. The controller paints them behind the
  // stationary cards during the move.
  movingKeys: Set<string>;
  // Stops the Move immediately, for cards and edges, so a newer relayout can
  // start.
  cancel: () => void;
}

export function applyMove(plan: MovePlan, ctx: MoveCtx): ApplyResult {
  const cards = slideCards(plan, ctx);
  const edges = slideEdges(plan, ctx);
  return {
    anims: edges === null ? cards.anims : [...cards.anims, edges.driver],
    movingKeys: cards.keys,
    cancel: () => {
      for (const anim of cards.anims) anim.cancel();
      edges?.cancel();
    }
  };
}

// The <g> transform is in SVG user space. So the screen delta is divided by the
// scale, and the slide runs in user units. It adds to the base translate of the
// card (composite: 'add').
function slideCards(plan: MovePlan, ctx: MoveCtx) {
  const { root, scale, fromScale, timing } = ctx;
  const elements = liveElements(
    root,
    '[data-box-key]:not(.ghost)',
    'data-box-key'
  );
  const k = fromScale / scale;
  const scales = Math.abs(k - 1) >= SCALE_EPS;
  const anims: Animation[] = [];
  const keys = new Set<string>();
  for (const b of plan.boxes) {
    const ox = (b.from.x - b.to.x) / scale;
    const oy = (b.from.y - b.to.y) / scale;
    // A zoom change animates every survivor, also when its centre did not move.
    if (!moved(ox, oy) && !scales) continue;
    const el = elements.get(b.key);
    if (el === undefined) continue;
    keys.add(b.key);
    anims.push(
      el.animate(cardKeyframes(ox, oy, k, scales), {
        delay: timing.delay,
        duration: timing.duration,
        easing: timing.easing,
        // Holds the start during the delay. Else the card snaps when the
        // animation starts.
        fill: 'backwards',
        composite: 'add'
      })
    );
  }
  return { anims, keys };
}

interface EdgeTween {
  el: Element;
  kind: LineKind;
  from: Point[];
  to: Point[];
  // The path that Lit rendered (the end of the slide), and the last path
  // written here.
  final: string;
  written: string;
}

// True while the line shows the last path that the slide wrote. A newer render
// can draw the line again during the slide, for example after a delete reads
// the Tree again. Then the line keeps that render, and the slide stops for it.
// Else the slide would put back the old path at its end.
function live(tw: EdgeTween) {
  return tw.el.getAttribute('d') === tw.written;
}

function lerp(a: Point, b: Point, t: number) {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

// Each point slides from its old visual position (newLocal + (oldScreen −
// newScreen) / scale) to its new local position. So the line follows the cards.
//
// The path builds again from the interpolated points at each frame, and does
// not animate. WebKit (the WKWebView of the macOS app) cannot animate `d`, and
// a path stretched by a transform smears there (ADR-0009). The new build also
// keeps the rounded corners round during the slide. The progress comes from a
// Web Animation without a target, with the timing of the Move. So the eased
// progress of each frame matches the progress of the cards.
function slideEdges(plan: MovePlan, ctx: MoveCtx) {
  const { root, scale, timing } = ctx;
  const elements = liveElements(root, '.edge:not(.ghost)', 'data-edge-key');
  const tweens: EdgeTween[] = [];
  for (const e of plan.edges) {
    const el = elements.get(e.key);
    if (el === undefined) continue;
    const from = e.local.map((p, i) => ({
      x: p.x + (e.from[i]!.x - e.to[i]!.x) / scale,
      y: p.y + (e.from[i]!.y - e.to[i]!.y) / scale
    }));
    // Skips the edge only when every point is at rest.
    if (!from.some((p, i) => moved(p.x - e.local[i]!.x, p.y - e.local[i]!.y))) {
      continue;
    }
    const final = el.getAttribute('d') ?? edgePath(e.kind, e.local);
    tweens.push({ el, kind: e.kind, from, to: e.local, final, written: final });
  }
  if (tweens.length === 0) return null;

  const driver = new Animation(
    new KeyframeEffect(null, null, {
      delay: timing.delay,
      duration: timing.duration,
      easing: timing.easing,
      // Gives 0 during the delay and 1 at the end, never null.
      fill: 'both'
    }),
    document.timeline
  );
  let stopped = false;
  function write(t: number) {
    for (const tw of tweens) {
      if (!live(tw)) continue;
      tw.written = edgePath(
        tw.kind,
        tw.from.map((p, i) => lerp(p, tw.to[i]!, t))
      );
      tw.el.setAttribute('d', tw.written);
    }
  }
  // Puts every line back on its rendered path, unless a newer render already
  // replaced it. Lit does that only when the path changed.
  function restore() {
    for (const tw of tweens) {
      if (live(tw)) tw.el.setAttribute('d', tw.final);
    }
  }
  function frame() {
    if (stopped) return;
    if (driver.playState === 'finished') {
      restore();
      return;
    }
    write(driver.effect?.getComputedTiming().progress ?? 0);
    requestAnimationFrame(frame);
  }
  driver.play();
  write(0);
  requestAnimationFrame(frame);
  return {
    driver,
    cancel: () => {
      stopped = true;
      driver.cancel();
      restore();
    }
  };
}
