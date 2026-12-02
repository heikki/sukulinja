import { html, LitElement, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';

import type { Point, Transform } from '@/client/pan-zoom';
import type { Box } from '@/common/types';

import { boxOnStage } from './geometry';
import { stageBoxesStyles } from './styles';

// One Box over the picture. Its key is the same as the key of its row in the
// list next to it. A `marked` Box always shows, as the Box of the viewer. A
// `faint` Box waits for its removal. A `shown` Box also shows, lighter, as a
// new found Box.
export interface StageBox {
  key: string;
  box: Box;
  marked: boolean;
  faint?: boolean;
  shown?: boolean;
}

// A press that moves further than this is a pan, not a click.
const CLICK_SLOP_PX = 4;

// The Boxes over the picture, which move with it. Each Box shows while it is
// marked or its key is `hovered`.
//
// - The marked Boxes get the pointer. With `live`, all Boxes get it.
// - A hover on a Box sends its key with `box-hover`, and null at the end. A
//   click sends its key with `box-pick`.
// - A marked Box has `data-own`, for the menu of a right-click on it. Each Box
//   has its key as `data-key`.
// - Presses, wheels and pinches continue to the stage, so a drag that starts on
//   a Box still pans.
@customElement('sl-stage-boxes')
class StageBoxesElement extends LitElement {
  static override styles = stageBoxesStyles;

  @property({ attribute: false }) boxes: StageBox[] = [];
  @property({ attribute: false }) view: Transform | null = null;
  @property({ attribute: false }) hovered: string | null = null;
  @property({ type: Boolean, reflect: true }) live = false;

  private pressedAt: Point | null = null;

  private ask(type: string, detail: unknown) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }

  private onClick(e: MouseEvent, key: string) {
    const from = this.pressedAt;
    this.pressedAt = null;
    if (from === null) return;
    const moved = Math.hypot(e.clientX - from.x, e.clientY - from.y);
    if (moved < CLICK_SLOP_PX) this.ask('box-pick', key);
  }

  private renderBox(b: StageBox, view: Transform) {
    const at = boxOnStage(b.box, view);
    const classes = [
      'box',
      b.marked ? 'marked' : '',
      b.faint === true ? 'faint' : '',
      b.shown === true ? 'shown' : '',
      b.key === this.hovered ? 'hovered' : ''
    ].join(' ');
    return html`
      <div
        class=${classes}
        data-own=${b.marked ? 'true' : nothing}
        data-key=${b.key}
        style="left: ${at.left}px; top: ${at.top}px; width: ${
          at.width
        }px; height: ${at.height}px"
        @mousedown=${(e: MouseEvent) => {
          this.pressedAt = { x: e.clientX, y: e.clientY };
        }}
        @click=${(e: MouseEvent) => {
          this.onClick(e, b.key);
        }}
        @mouseenter=${() => {
          this.ask('box-hover', b.key);
        }}
        @mouseleave=${() => {
          this.ask('box-hover', null);
        }}
      ></div>
    `;
  }

  override render() {
    const { view } = this;
    if (view === null) return nothing;
    return this.boxes.map((b) => this.renderBox(b, view));
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-stage-boxes': StageBoxesElement;
  }
}
