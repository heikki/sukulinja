import { html, LitElement } from 'lit';
import { customElement, property } from 'lit/decorators.js';

import { controlStyles, toolbarStyles } from './styles';

@customElement('sl-viewer-toolbar')
class ViewerToolbarElement extends LitElement {
  static override styles = [controlStyles, toolbarStyles];

  @property() heading = '';

  override render() {
    return html`<span class="title">${this.heading}</span><slot></slot>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-viewer-toolbar': ViewerToolbarElement;
  }
}
