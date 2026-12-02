import { html, LitElement, nothing } from 'lit';
import type { PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import { focusRingStyles } from '@/client/focus-ring';
import { easeOutCubic, reducedMotion } from '@/client/pan-zoom';

import { sideDockStyles } from './styles';

// The width of the closed dock.
export const RAIL_PX = 40;
const MIN_PX = 260;
const MAX_PX = 640;
// The duration of the open or close of the dock. A pan at the same time has the
// same duration and easing, so the two move together.
export const SLIDE_MS = 200;

export type OpenChangeEvent = CustomEvent<boolean>;
export type WidthChangeEvent = CustomEvent<number>;

// A collapsible column at the left edge of the chart.
//
// - When open, it shows a header over its scroll content, at `width` with a
//   resize edge. The header is the `header` slot or the `heading`. A click on
//   it collapses the dock.
// - When collapsed, it is a narrow rail with the `heading`. A click opens it.
// - Only these actions open and close it.
// - The header holds a button, its chevron, for the keyboard. The header is not
//   a button itself, because each Space in a field in the slot would press it.
// - The dock animates its own width between the two states, so it is
//   controlled. It sends `open-change` and `width-change` (at drag release),
//   and the host sets `open` and `width` back.
@customElement('sl-side-dock')
class SideDockElement extends LitElement {
  static override styles = [focusRingStyles, sideDockStyles];

  @property({ type: Boolean, reflect: true }) open = false;
  @property({ type: Number }) width = 380;
  @property() heading = '';

  // The painted width. It follows `open` during the slide, and `width` during a
  // drag.
  @state() private shown = RAIL_PX;
  @state() private dragWidth: number | null = null;

  private slide: number | null = null;

  private get target() {
    return this.open ? (this.dragWidth ?? this.width) : RAIL_PX;
  }

  // Sets its width immediately, before its first update. The chart next to it
  // measures the start of its canvas in the same update that adds the dock. A
  // later widening of the dock would push a restored view to the side.
  override connectedCallback() {
    super.connectedCallback();
    this.style.width = `${this.target}px`;
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.stopSlide();
  }

  protected override willUpdate(changed: PropertyValues<this>) {
    if (changed.has('open') && this.hasUpdated && !reducedMotion()) {
      this.startSlide(this.shown, this.target);
    } else if (this.slide === null) {
      this.shown = this.target;
    }
  }

  protected override updated() {
    this.style.width = `${this.shown}px`;
  }

  private startSlide(from: number, to: number) {
    this.stopSlide();
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / SLIDE_MS);
      // Whole pixels, so the canvas origin and the held pan move together.
      this.shown = Math.round(from + (to - from) * easeOutCubic(t));
      this.slide = t < 1 ? requestAnimationFrame(step) : null;
    };
    this.slide = requestAnimationFrame(step);
  }

  private stopSlide() {
    if (this.slide !== null) cancelAnimationFrame(this.slide);
    this.slide = null;
  }

  private request(open: boolean) {
    this.dispatchEvent(
      new CustomEvent<boolean>('open-change', { detail: open })
    );
  }

  private readonly onResizeStart = (e: PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = this.width;
    const move = (m: PointerEvent) => {
      const w = startW + m.clientX - startX;
      this.dragWidth = Math.min(MAX_PX, Math.max(MIN_PX, w));
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      const w = this.dragWidth;
      this.dragWidth = null;
      if (w !== null && w !== this.width) {
        this.dispatchEvent(
          new CustomEvent<number>('width-change', { detail: w })
        );
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  override render() {
    const width = this.dragWidth ?? this.width;
    return html`
      <div class="content" style="width:${width}px" ?inert=${!this.open}>
        <div
          class="header"
          @click=${() => {
            this.request(false);
          }}
        >
          <slot name="header">
            <span class="heading">${this.heading}</span>
          </slot>
          <button class="chevron" aria-label="Hide the details">‹</button>
        </div>
        <slot></slot>
      </div>
      <button
        class="rail"
        ?inert=${this.open}
        @click=${() => {
          this.request(true);
        }}
      >
        <span aria-hidden="true">›</span>
        <span class="rail-heading">${this.heading}</span>
      </button>
      ${
        this.open
          ? html`<div
              class="resize ${this.dragWidth === null ? '' : 'active'}"
              @pointerdown=${this.onResizeStart}
            ></div>`
          : nothing
      }
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-side-dock': SideDockElement;
  }
}
