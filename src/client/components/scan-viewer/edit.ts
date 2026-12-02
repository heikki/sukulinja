import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { html, LitElement, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';

import { ApiError } from '@/client/dataset-api';
import { actionStyles } from '@/client/dialog-styles';
import { appState } from '@/client/state';
import type { AppState } from '@/client/state';

import { renderLeaveAsk } from '../ask/leave';
import { controlStyles, editActionsStyles } from '../box-stage/styles';
import { scanEditStyles } from './edit-styles';

function stop(e: Event) {
  e.stopPropagation();
}

// Cancel and Save at the foot of the pane next to the scan, while the Box of a
// new or edited Entry is pending (entry-form.ts). A move away from the source
// first asks in a modal whether to discard the Box. Pointer and wheel input
// stays here, so a press does not pan.
@customElement('sl-scan-edit')
class ScanEditElement extends SignalWatcher(LitElement) {
  static override styles = [
    controlStyles,
    editActionsStyles,
    actionStyles,
    scanEditStyles
  ];

  @consume({ context: appState }) private readonly state!: AppState;

  @state() private saving = false;
  // The words of the server for a refused save.
  @state() private refused: string | null = null;

  override connectedCallback() {
    super.connectedCallback();
    for (const type of ['mousedown', 'wheel', 'dblclick', 'contextmenu']) {
      this.addEventListener(type, stop);
    }
  }

  private async save() {
    this.saving = true;
    this.refused = null;
    try {
      await this.state.chart.save();
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      this.refused = err.message;
    } finally {
      this.saving = false;
    }
  }

  private renderSave(run: () => void) {
    return html`<button class="primary" ?disabled=${this.saving} @click=${run}>
      ${this.saving ? 'Saving…' : 'Save'}
    </button>`;
  }

  private renderAsk() {
    return renderLeaveAsk({
      keep: () => {
        this.state.viewer.answer('keep');
      },
      discard: () => {
        this.state.viewer.answer('discard');
      }
    });
  }

  private renderActions() {
    return html`
      <div class="actions">
        <button
          ?disabled=${this.saving}
          @click=${() => {
            this.refused = null;
            this.state.viewer.cancel();
          }}
        >
          Cancel
        </button>
        ${this.renderSave(() => {
          void this.save();
        })}
      </div>
    `;
  }

  override render() {
    if (this.state.viewer.pending.get() === null) return nothing;
    return this.renderAsking(this.renderSaving());
  }

  // The buttons of the pane stay under the question. Cancel there goes back to
  // them, for a save.
  private renderSaving() {
    return this.state.viewer.leaving.get()
      ? html`${this.renderActions()} ${this.renderAsk()}`
      : this.renderActions();
  }

  // The reason for a refused save, and the question.
  private renderAsking(asking: unknown) {
    return html`
      ${
        this.refused === null
          ? nothing
          : html`<p class="refused">${this.refused}</p>`
      }
      ${asking}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-scan-edit': ScanEditElement;
  }
}
