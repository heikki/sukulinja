import { css, html, LitElement } from 'lit';
import type { PropertyValues } from 'lit';
import { customElement, property } from 'lit/decorators.js';

const SLIDE_MS = 200;
// Ease-out cubic, as for the slide of the dock.
const EASING = 'cubic-bezier(0.33, 1, 0.68, 1)';

function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// The content that a chevron shows or hides, with a slide of its height. When
// shut, it stays rendered but out of the layout. So it shows its content during
// the slide shut. A reversal in the middle of a slide starts from the current
// height.
@customElement('sl-fold')
class FoldElement extends LitElement {
  // flow-root keeps the margins of the content inside, with or without a clip.
  // So they do not jump at the end of a slide.
  static override styles = css`
    :host {
      display: flow-root;
    }

    :host(:not([open]):not([sliding])) {
      display: none;
    }

    :host([sliding]) {
      overflow: hidden;
    }
  `;

  @property({ type: Boolean, reflect: true }) open = false;

  private slide: Animation | null = null;
  // The start height of a slide. The fold reads it before `open` changes the
  // layout.
  private from: number | null = null;

  // Resolves after the slide of a pending change of `open` ends.
  async settled() {
    await this.updateComplete;
    await this.slide?.finished.catch(() => undefined);
  }

  protected override willUpdate(changed: PropertyValues<this>) {
    const slides = changed.has('open') && this.hasUpdated && !reducedMotion();
    this.from = slides ? this.getBoundingClientRect().height : null;
  }

  protected override updated() {
    const { from } = this;
    if (from === null) return;
    this.slide?.cancel();
    this.toggleAttribute('sliding', true);
    const to = this.open ? this.scrollHeight : 0;
    const slide = this.animate(
      [{ height: `${from}px` }, { height: `${to}px` }],
      { duration: SLIDE_MS, easing: EASING }
    );
    this.slide = slide;
    slide.onfinish = () => {
      this.slide = null;
      this.toggleAttribute('sliding', false);
    };
  }

  // eslint-disable-next-line @typescript-eslint/class-methods-use-this -- Lit's render hook
  override render() {
    return html`<slot></slot>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-fold': FoldElement;
  }
}
