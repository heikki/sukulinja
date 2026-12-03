import { html, LitElement } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import { RAIL_PX } from '@/client/shared/components/side-dock';
import { WidthSlide } from '@/client/shared/components/side-dock/slide';
import { reducedMotion } from '@/client/shared/ui/pan-zoom';

import { controlStyles, sidePaneStyles } from './styles';

// The collapsed state for the rest of the visit, for all viewers and their
// content.
let collapsed = false;

const OPEN_PX = 256;

// It holds its slotted content, and at its foot, the `foot` slot. As in the
// person dock, the whole header hides it. When hidden, a rail with the heading
// shows it again.
@customElement('sl-side-pane')
class SidePaneElement extends LitElement {
  static override styles = [controlStyles, sidePaneStyles];

  @property() heading = '';
  // The open width in px. It is the width of the pane that replaces it, if any,
  // so the picture next to it keeps its space.
  @property({ type: Number }) width = OPEN_PX;

  // The painted width. It follows `collapsed` during the slide, as in the
  // person dock.
  @state() private shown: number | null = null;
  private readonly slide = new WidthSlide((px) => {
    this.shown = px;
  });

  private readonly toggle = () => {
    collapsed = !collapsed;
    this.toggleAttribute('collapsed', collapsed);
    const to = collapsed ? RAIL_PX : this.width;
    if (reducedMotion()) this.shown = to;
    else this.slide.start(this.painted(), to);
  };

  private painted() {
    return this.shown ?? (collapsed ? RAIL_PX : this.width);
  }

  override connectedCallback() {
    super.connectedCallback();
    this.toggleAttribute('collapsed', collapsed);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.slide.stop();
  }

  protected override updated() {
    this.style.width = `${this.painted()}px`;
  }

  override render() {
    return html`
      <div class="content" style="width:${this.width}px" ?inert=${collapsed}>
        <button class="head" @click=${this.toggle}>
          <h2>${this.heading}</h2>
          <span class="chevron" aria-hidden="true">›</span>
        </button>
        <div class="list"><slot></slot></div>
        <slot name="foot"></slot>
      </div>
      <button class="rail" ?inert=${!collapsed} @click=${this.toggle}>
        <span aria-hidden="true">‹</span>
        <span class="rail-heading">${this.heading}</span>
      </button>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-side-pane': SidePaneElement;
  }
}
