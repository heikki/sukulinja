// The Selected box: the card of the Selected person with the ring, and the
// start of the arrow key steps. A step moves it immediately. Its person becomes
// selected after the keys pause. So a held arrow does not load every person on
// its path.

import type { Box, EmitOutput, Point } from './emit';
import { stepFrom } from './steps';
import type { Step } from './steps';

const PAUSE_MS = 250;

export class SelectedBox {
  private chart: EmitOutput | null = null;
  private key: string | null = null;
  // A step with a person that waits for the selection. Until then, the box is
  // ahead of the Selected person.
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly on: {
      // Selects the person of the step.
      select: (id: number) => void;
      pauseMs?: number;
    }
  ) {}

  get box() {
    return this.chart?.boxes.find((b) => b.key === this.key);
  }

  isRinged(box: Box) {
    return box.key === this.key;
  }

  copiesOf(id: number) {
    return this.chart?.boxes.filter((b) => b.personId === id) ?? [];
  }

  // Every drawn person, each one time, in the draw order.
  people() {
    return [...new Set(this.chart?.boxes.map((b) => b.personId) ?? [])];
  }

  // The drawn chart. The box stays while it still draws as the Selected person
  // or while a step waits, as across a Generation Relayout. Else it is the copy
  // of the Selected person that `inView` picks from their centres, as on a
  // reload, Back or Forward, or a Root Relayout.
  drawn(
    chart: EmitOutput,
    selectedId: number | null,
    inView: (centers: Point[]) => number | null
  ) {
    this.chart = chart;
    const kept = this.box;
    if (
      kept !== undefined &&
      (this.timer !== null || kept.personId === selectedId)
    ) {
      return;
    }
    const copies = selectedId === null ? [] : this.copiesOf(selectedId);
    this.key = copies[inView(copies.map((b) => b.pos)) ?? 0]?.key ?? null;
  }

  // A click on it, or a selection that shows it. A waiting step is dropped.
  pick(key: string | null) {
    this.cancel();
    this.key = key;
  }

  // The step of an arrow key, to its target box, or null for no target.
  step(step: Step) {
    const { box, chart } = this;
    if (box === undefined || chart === null) return null;
    const next = stepFrom(chart.boxes, box.key, step);
    if (next === null) return null;
    this.key = next.key;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.flush();
    }, this.on.pauseMs ?? PAUSE_MS);
    return next;
  }

  // Selects the person of the waiting step now.
  flush() {
    if (this.timer === null) return;
    this.cancel();
    const box = this.box;
    if (box !== undefined) this.on.select(box.personId);
  }

  cancel() {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
