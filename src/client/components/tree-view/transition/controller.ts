// Owns the three phases of the Transition from one chart to the next. It
// records the FLIP "First" before the relayout. After the Pin settles, it asks
// the Planner for one plan that puts every box and edge in exactly one phase.
// Then it plays the plan.
//
// - Move: slides the survivors. A newer relayout cancels a Move that runs.
// - Enter: flags the new items, so they fade in.
// - Leave: renders the departures as ghosts and fades them out.
//
// The pure Planner decides *what*. The Schedule decides *when*. This controller
// drives the Move through apply.ts, and Enter and Leave through CSS classes. It
// never owns the Pin (ADR-0004). The element calls applyPendingPin(), then
// settle().

import type { ReactiveController, ReactiveControllerHost } from 'lit';

import type { Box, DrawnLine, EmitOutput, Point } from '../emit';
import { card } from '../renderer';
import { applyMove } from './apply';
import type { ApplyResult } from './apply';
import { captureFirst, enterAll, planTransition } from './planner';
import type {
  EnterPlan,
  FirstScreen,
  LeavePlan,
  MovePlan,
  RelayoutKind,
  ToScreen
} from './planner';
import { transitionSchedule } from './schedule';
import type { Schedule } from './schedule';

interface TransitionPort {
  // chart→screen under the *current* viewport: the old viewport at the capture,
  // the new viewport at the settle.
  toScreen: ToScreen;
  scale: () => number;
  root: () => ParentNode;
  // False before the first pan applies. Until then, the capture does nothing.
  panReady: () => boolean;
  // The screen shift of every card from the last Nudge, read one time in each
  // settle.
  camera: () => Point;
}

// The Ghost layer: the departing boxes and edges of the relayout at their old
// chart-local geometry. It also has the screen position of the old chart origin
// and the old scale, which put a ghost at its last position. The layer draws in
// its own overlay with the size of the canvas, not inside the SVG of the chart.
// So the extents of the new chart, which can be much smaller, cannot clip it.
interface LeaveLayer {
  boxes: Box[];
  edges: DrawnLine[];
  origin: Point;
  scale: number;
}

function emptyLeaveLayer(): LeaveLayer {
  return { boxes: [], edges: [], origin: { x: 0, y: 0 }, scale: 1 };
}

// The capture reference: the chart origin. Its old screen position anchors the
// Ghost layer.
const LEAVE_REF: Point = { x: 0, y: 0 };

// The full span of a phase. After delay + duration, its fade is done.
function fadeLifespan(timing: { delay: number; duration: number }) {
  return timing.delay + timing.duration;
}

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// The capture before the render of the new layout, through the *old* viewport.
// settle() uses it one time. It has the FLIP "First" positions (with the old
// chart), a reference point for the Leave phase, and the Relayout kind. It is
// one unit, so the lifecycle is a single null check.
interface Pending {
  first: FirstScreen;
  captureRef: Point | null;
  // The viewport scale at the capture. A back or forward step can restore a
  // different zoom. So the Move eases the size of each card from this old scale
  // to the new scale.
  captureScale: number;
  kind: RelayoutKind;
}

export class TransitionController implements ReactiveController {
  // The timing policy. The Move reads it. The element copies the Enter and
  // Leave timings into CSS custom properties. Each settle calculates it again
  // from the travel of the survivors.
  private _schedule: Schedule = transitionSchedule(0);

  // The chart that is painted on the screen now, so the next relayout can read
  // the old position of each card. The new chart commits between the capture
  // and the settle.
  private chart: EmitOutput | null = null;
  // The capture snapshot, for settle(). It is null when no relayout runs.
  private pending: Pending | null = null;
  // The running Move. A newer relayout cancels it.
  private move: ApplyResult | null = null;
  // The keys of the sliding cards. They render behind the stationary cards, so
  // movers go under them.
  private _movingKeys = new Set<string>();
  // Protects the async clear from a newer move.
  private moveGen = 0;

  // The Enter phase: the instance keys of the items that fade in now. A timer
  // drops them after the fade. CSS owns the fade, its delay and its stop under
  // reduced motion.
  private _enteringBoxKeys: ReadonlySet<string> = new Set();
  private _enteringEdgeKeys: ReadonlySet<string> = new Set();
  private enterClearTimer: ReturnType<typeof setTimeout> | null = null;

  // The Leave phase: the Ghost layer that the element renders. A timer drops it
  // after the fade. playLeave cancels that timer before it installs a new
  // layer. So no generation guard is necessary. The Move needs one, because its
  // finish Promise cannot be cancelled.
  private _leaving: LeaveLayer = emptyLeaveLayer();
  private leaveClearTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly host: ReactiveControllerHost,
    private readonly port: TransitionPort
  ) {
    host.addController(this);
  }

  get movingKeys(): ReadonlySet<string> {
    return this._movingKeys;
  }

  get enteringBoxKeys(): ReadonlySet<string> {
    return this._enteringBoxKeys;
  }

  get enteringEdgeKeys(): ReadonlySet<string> {
    return this._enteringEdgeKeys;
  }

  get leaving(): LeaveLayer {
    return this._leaving;
  }

  get schedule(): Schedule {
    return this._schedule;
  }

  hostDisconnected() {
    this.move?.cancel();
    if (this.enterClearTimer !== null) clearTimeout(this.enterClearTimer);
    if (this.leaveClearTimer !== null) clearTimeout(this.leaveClearTimer);
  }

  // Each painted render gives the chart, so the next capture can read its
  // screen geometry. The first render fades in the whole chart.
  retainChart(chart: EmitOutput) {
    if (this.chart === null) this.setEntering(enterAll(chart));
    this.chart = chart;
  }

  // Flags the items that fade in, and drops the flags after the full fade. So
  // the next change starts clean.
  private setEntering(entering: EnterPlan) {
    this._enteringBoxKeys = entering.boxKeys;
    this._enteringEdgeKeys = entering.edgeKeys;
    if (this.enterClearTimer !== null) clearTimeout(this.enterClearTimer);
    this.enterClearTimer = null;
    if (entering.boxKeys.size === 0 && entering.edgeKeys.size === 0) return;
    this.enterClearTimer = setTimeout(() => {
      this.enterClearTimer = null;
      this._enteringBoxKeys = new Set();
      this._enteringEdgeKeys = new Set();
      this.host.requestUpdate();
    }, fadeLifespan(this._schedule.enter));
  }

  // FLIP "First": records the screen positions through the old viewport before
  // the render of the new layout. It does nothing with no chart, no pan yet, or
  // reduced motion. Then `pending` stays null, and settle() does nothing.
  capture(kind: RelayoutKind) {
    if (
      this.chart === null ||
      !this.port.panReady() ||
      prefersReducedMotion()
    ) {
      return;
    }
    this.pending = {
      kind,
      first: captureFirst(this.chart, this.port.toScreen),
      captureRef: this.port.toScreen(LEAVE_REF),
      captureScale: this.port.scale()
    };
  }

  // FLIP "Last" and "Play". After the pinned layout settles, it slides each
  // survivor from its old position to its new position. Edges follow their
  // cards. It fades in the new items and fades out the departures. It cancels a
  // running move, so fast relayouts do not stack.
  settle() {
    const pending = this.pending;
    this.pending = null;
    if (pending === null || this.chart === null) return;
    this.move?.cancel();
    // The overlap test uses the larger of the two zooms. So a step with a zoom
    // change never lets a slide touch a card.
    const cardScale = Math.max(this.port.scale(), pending.captureScale);
    const plan = planTransition(pending.first, this.chart, {
      kind: pending.kind,
      toScreen: this.port.toScreen,
      card: { width: card.boxW * cardScale, height: card.boxH * cardScale },
      camera: this.port.camera()
    });
    this._schedule = transitionSchedule(farthestTravel(plan.move));
    this.setEntering({
      boxKeys: carryOver(
        plan.enter.boxKeys,
        this._enteringBoxKeys,
        plan.pairs.boxes
      ),
      edgeKeys: carryOver(
        plan.enter.edgeKeys,
        this._enteringEdgeKeys,
        plan.pairs.edges
      )
    });
    const move = applyMove(plan.move, {
      root: this.port.root(),
      scale: this.port.scale(),
      fromScale: pending.captureScale,
      timing: this._schedule.move
    });
    this.move = move;
    this._movingKeys = move.movingKeys;
    this.playLeave(plan.leave, pending);
    // Renders again, so the entering flags and the Ghost layer paint, and the
    // sliders go behind the stationary cards.
    this.host.requestUpdate();
    const gen = ++this.moveGen;
    if (this._movingKeys.size === 0) return;
    // Clears the sliders at the end of the move, unless a newer move started.
    void Promise.allSettled(move.anims.map((a) => a.finished)).then(() => {
      if (this.moveGen !== gen) return;
      this._movingKeys = new Set();
      this.host.requestUpdate();
    });
  }

  // Renders the dropped items as Ghosts at their last screen position, and
  // clears the layer after the fade. It always installs a new layer (which can
  // be empty) and cancels an earlier timer. So a newer relayout replaces it
  // cleanly.
  private playLeave({ boxes, edges }: LeavePlan, pending: Pending) {
    const { captureRef } = pending;
    this._leaving =
      captureRef === null
        ? emptyLeaveLayer()
        : { boxes, edges, origin: captureRef, scale: pending.captureScale };
    if (this.leaveClearTimer !== null) clearTimeout(this.leaveClearTimer);
    this.leaveClearTimer = null;
    if (boxes.length === 0 && edges.length === 0) return;
    this.leaveClearTimer = setTimeout(() => {
      this.leaveClearTimer = null;
      this._leaving = emptyLeaveLayer();
      this.host.requestUpdate();
    }, fadeLifespan(this._schedule.leave));
  }
}

// The slide distance of the surviving card with the longest travel, in screen
// px.
function farthestTravel({ boxes }: MovePlan) {
  return Math.max(
    0,
    ...boxes.map((b) => Math.hypot(b.to.x - b.from.x, b.to.y - b.from.y))
  );
}

// The new items of the relayout, and each survivor with a running Enter fade
// from an earlier relayout (with its new key). So fast relayouts do not snap a
// half-faded card to full opacity.
function carryOver(
  entering: Set<string>,
  stillFading: ReadonlySet<string>,
  pairs: Map<string, string>
) {
  const out = new Set(entering);
  for (const key of stillFading) {
    const next = pairs.get(key);
    if (next !== undefined) out.add(next);
  }
  return out;
}
