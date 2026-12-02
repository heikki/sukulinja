import { css, html, LitElement, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';

import { focusRingStyles } from '@/client/focus-ring';

// One of the icon buttons in the top-right corner of the chart, next to
// Settings. It opens and closes a panel over the chart. The icon is its
// content, and `label` names it. `expanded` is true when its panel is open. The
// owner keeps the open state, and gets its clicks as for any button. `popup`
// names its target for assistive technology. It is empty when the button opens
// no popup, as Find person changes into its field.
@customElement('sl-corner-button')
class CornerButtonElement extends LitElement {
  // The focus on the element goes to its button.
  static override shadowRootOptions = {
    ...LitElement.shadowRootOptions,
    delegatesFocus: true
  };

  static override styles = [
    focusRingStyles,
    css`
      :host {
        display: inline-flex;
      }
      :host([hidden]) {
        display: none;
      }
      button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 2rem;
        height: 2rem;
        padding: 0;
        background: var(--card);
        color: var(--muted);
        border: 1px solid var(--border);
        border-radius: 6px;
        cursor: pointer;
      }
      button:hover,
      button[aria-expanded='true'] {
        color: var(--accent);
        border-color: var(--accent);
      }
      ::slotted(svg) {
        width: 1rem;
        height: 1rem;
      }
    `
  ];

  @property() label = '';

  @property({ type: Boolean }) expanded = false;

  @property() popup = 'dialog';

  override render() {
    return html`<button
      aria-label=${this.label}
      aria-haspopup=${this.popup === '' ? nothing : this.popup}
      aria-expanded=${this.popup === '' ? nothing : this.expanded ? 'true' : 'false'}
    >
      <slot></slot>
    </button>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-corner-button': CornerButtonElement;
  }
}
