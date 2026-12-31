import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement } from 'lit/decorators.js';

import { volumeTitle } from '@/client/common/data/link-labels';
import { sshyMark } from '@/client/common/data/volume-labels';
import { appState } from '@/client/common/state';
import type { AppState } from '@/client/common/state';

import '@/client/common/components/box-stage/toolbar';

@customElement('sl-scan-toolbar')
class ScanToolbarElement extends SignalWatcher(LitElement) {
  static override styles = css`
    :host {
      display: contents;
    }

    .sshy {
      /* Next to the title: a space, not the gap of the bar. It has the line
         of the title text. */
      position: relative;
      top: 1px;
      flex-shrink: 0;
      margin-left: -0.45rem;
      line-height: normal;
      color: var(--muted);
    }

    a {
      color: var(--accent);
      text-decoration: none;
    }

    a:hover {
      text-decoration: underline;
    }
  `;

  @consume({ context: appState }) private readonly state!: AppState;

  // The site of the Images, when it is not Astia. The link opens the page of the
  // shown Image there.
  private renderSshy() {
    const { sshy } = this.state.viewer;
    const mark = sshyMark(sshy.at.get());
    const address = sshy.address();
    if (mark === null || address === null) return nothing;
    return html`<span class="sshy" title=${mark.title}
      >· <a href=${address} target="_blank" rel="noopener">SSHY</a>${
        mark.now === null ? nothing : html` · ${mark.now}`
      }</span
    >`;
  }

  override render() {
    const { viewer } = this.state;
    if (viewer.opened.get() === null) return nothing;
    const shown = viewer.volume.get();
    const source = viewer.source.get();
    // With no shown Volume, it is the archive where the search did not find the
    // source.
    const named =
      shown === null && source?.link === null
        ? source.unlinked.archive
        : viewer.archive.get();
    const archive = named === null || named === undefined ? '' : `${named} · `;
    const volume = shown === null ? 'No Volume' : volumeTitle(shown.label);
    return html`<sl-viewer-toolbar heading=${`${archive}${volume}`}
      >${this.renderSshy()}</sl-viewer-toolbar
    >`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-scan-toolbar': ScanToolbarElement;
  }
}
