import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement } from 'lit/decorators.js';

import { volumeTitle } from '@/client/link-labels';
import { appState } from '@/client/state';
import type { AppState } from '@/client/state';

import '../box-stage/toolbar';

// The one row of the Scan viewer: the archive and the shown Volume.
@customElement('sl-scan-toolbar')
class ScanToolbarElement extends SignalWatcher(LitElement) {
  static override styles = css`
    :host {
      display: contents;
    }
  `;

  @consume({ context: appState }) private readonly state!: AppState;

  override render() {
    const { viewer } = this.state;
    if (viewer.opened.get() === null) return nothing;
    const shown = viewer.volume.get();
    const source = viewer.source.get();
    // The archive of the Volume. With no shown Volume, it is the archive where
    // the search did not find the source.
    const named =
      shown === null && source?.link === null
        ? source.unlinked.archive
        : viewer.archive.get();
    const archive = named === null || named === undefined ? '' : `${named} · `;
    const volume = shown === null ? 'No Volume' : volumeTitle(shown.label);
    return html`<sl-viewer-toolbar
      heading=${`${archive}${volume}`}
    ></sl-viewer-toolbar>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-scan-toolbar': ScanToolbarElement;
  }
}
