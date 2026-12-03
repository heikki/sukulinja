import { css, html, LitElement } from 'lit';
import { customElement } from 'lit/decorators.js';

import { focusRingStyles } from '@/client/ui/focus-ring';

// A × with the width of the height of a line of 1.2. It is drawn at the centre,
// because a glyph is low in its line. Use it with `crossStyles`.
export const cross = html`<span class="x"
  ><svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
    <path
      d="M1 1 9 9M9 1 1 9"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linecap="round"
    /></svg
></span>`;

export const crossStyles = css`
  .x {
    display: inline-grid;
    place-items: center;
    width: 1.2em;
    height: 1.2em;
    vertical-align: top;
  }
`;

function stop(e: Event) {
  e.stopPropagation();
}

// The × of a viewer, over the top right corner of its picture. It is a
// transparent bubble, like the page of the Scan viewer. It sends `close`.
// Pointer and wheel input stays here, so a press does not pan.
@customElement('sl-viewer-close')
class ViewerCloseElement extends LitElement {
  static override styles = [
    focusRingStyles,
    crossStyles,
    css`
      :host {
        position: absolute;
        top: 0.75rem;
        right: 0.75rem;
        z-index: 2;
      }

      /* The same layout as the page bubble: an inline button on one line
         of the same height. So the two align in all engines. It is a
         square around its ×. */
      button {
        padding: 0.3rem;
        font: inherit;
        line-height: 1.2;
        border: 1px solid color-mix(in srgb, var(--border) 60%, transparent);
        border-radius: 999px;
        background: color-mix(in srgb, var(--card) 55%, transparent);
        backdrop-filter: blur(6px);
        color: var(--fg);
        cursor: pointer;
      }
    `
  ];

  override connectedCallback() {
    super.connectedCallback();
    for (const type of ['mousedown', 'wheel', 'dblclick', 'contextmenu']) {
      this.addEventListener(type, stop);
    }
  }

  override render() {
    return html`<button
      title="Close the viewer"
      aria-label="Close the viewer"
      @click=${() => {
        this.dispatchEvent(new CustomEvent('close'));
      }}
    >
      ${cross}
    </button>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-viewer-close': ViewerCloseElement;
  }
}
