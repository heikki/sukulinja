import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';

import { Asking } from '@/client/asking';
import type { AppApi } from '@/client/dataset-api/app';
import { focusRingStyles } from '@/client/focus-ring';
import { appApi } from '@/client/state';
import type { OffloadFolder } from '@/common/types';

import { folderName } from './helpers';
import { knownOf } from './known';

// The name of the set folder and the connection state of its drive, or a note
// for no folder. A hover shows its purpose, the full path, and the result of an
// offload without a folder.
function renderFolder(folder: OffloadFolder | null) {
  if (folder === null) {
    return html`<span
      class="muted"
      title="Without one, offloading a volume deletes the scans it doesn't keep"
      >Not set</span
    >`;
  }
  return html`<span
      class="path"
      title="${folder.path}
Offloaded volumes' scans are kept here"
      >${folderName(folder.path)}</span
    >
    ${
      folder.attached
        ? nothing
        : html`<span
            class="away"
            title="Scans offloaded there can't be opened until it is"
            >Drive not connected</span
          >`
    }`;
}

// The Offload folder row of Settings, under Scans on disk. It is the target of
// an offload for the Images that a Volume does not keep, for example an
// external drive. The row shows if its drive is connected. With no folder, an
// offload removes the Images. The folder picker of the app chooses it. After
// the choice, Stop using replaces the picker. Stop using removes the folder
// setting and deletes nothing in it. The row asks at each open of Settings.
// Until the answer comes, it shows the last state.
@customElement('sl-offload-folder')
class OffloadFolderElement extends LitElement {
  static override styles = [
    focusRingStyles,
    css`
      :host {
        display: grid;
        gap: 0.3rem;
        max-width: 16rem;
        font-size: 0.8rem;
      }
      .path {
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .muted {
        color: var(--muted);
        white-space: normal;
      }
      .away {
        color: var(--danger);
        white-space: normal;
      }
      .acts {
        display: flex;
        gap: 0.75rem;
      }
      button {
        padding: 0;
        border: 0;
        background: none;
        color: var(--accent);
        font: inherit;
        cursor: pointer;
      }
      button:hover:not(:disabled) {
        text-decoration: underline;
      }
      button:disabled {
        color: var(--muted);
        cursor: default;
      }
    `
  ];

  @consume({ context: appApi }) private readonly app!: AppApi;

  // It is undefined until the first request.
  @state() private folder: OffloadFolder | null | undefined = undefined;

  private readonly asking = new Asking(this);

  override connectedCallback() {
    super.connectedCallback();
    this.folder = knownOf(this.app).folder;
    void this.ask(async () => await this.app.offloadFolder());
  }

  private async ask(asked: () => Promise<OffloadFolder | null>) {
    await this.asking.run(async () => {
      const folder = await asked();
      this.folder = folder;
      knownOf(this.app).folder = folder;
    });
  }

  override render() {
    const { folder } = this;
    const { app } = this;
    return html`
      ${
        folder === undefined
          ? this.asking.refused === null
            ? html`<span class="muted">Asking the app…</span>`
            : nothing
          : renderFolder(folder)
      }
      ${
        this.asking.refused === null
          ? nothing
          : html`<span class="away">${this.asking.refused}</span>`
      }
      <div class="acts">
        ${
          folder === null || folder === undefined
            ? html`<button
                ?disabled=${this.asking.busy}
                @click=${() => {
                  void this.ask(async () => await app.chooseOffloadFolder());
                }}
              >
                Choose…
              </button>`
            : html`<button
                ?disabled=${this.asking.busy}
                title="Forgets the folder; nothing in it is deleted, but the scans offloaded there can't be opened until it's chosen again"
                @click=${() => {
                  void this.ask(async () => await app.clearOffloadFolder());
                }}
              >
                Stop using
              </button>`
        }
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-offload-folder': OffloadFolderElement;
  }
}
