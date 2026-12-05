import { css, html, LitElement, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';

import type { CitationRow } from '@/shared/types';

// The text of a source. The menu of the source edits it in a modal
// (source-text-form.ts). The other actions of the source (the default slot) are
// below the text.
@customElement('sl-source-text')
class SourceTextElement extends LitElement {
  static override styles = css`
    :host {
      display: block;
    }

    .text {
      margin: 0.25rem 0 0;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
  `;

  @property({ attribute: false }) citation!: CitationRow;
  // A text equal to the heading does not show again.
  @property() heading = '';

  override render() {
    const { text, page } = this.citation;
    const shown = text ?? page;
    return html`${
        shown === null || shown === this.heading
          ? nothing
          : html`<p class="text">${shown}</p>`
      } <slot></slot>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-source-text': SourceTextElement;
  }
}
