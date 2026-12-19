import { consume } from '@lit/context';
import { css, html, LitElement } from 'lit';
import { customElement, state } from 'lit/decorators.js';

import { Asking } from '@/client/common/data/asking';
import type { AppApi } from '@/client/common/data/dataset-api/app';
import { appApi } from '@/client/common/state';
import { valueOf } from '@/client/common/ui/event-target';
import { focusRingStyles } from '@/client/common/ui/focus-ring';
import type { AssistantKeyStatus } from '@/shared/types';

import { knownOf } from './known';

// The Assistant row of Settings. It shows if the assistant has an Anthropic API
// key, a field for a key, and Remove for the kept key. The key goes to the
// credential store of the system and never shows again. The row asks for the
// status at each draw, when Settings opens. Until the answer comes, it shows
// the last status.
@customElement('sl-assistant-key')
class AssistantKeyElement extends LitElement {
  static override styles = [
    focusRingStyles,
    css`
      :host {
        display: grid;
        gap: 0.4rem;
        font-size: 0.85rem;
      }
      .row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.75rem;
      }
      .muted {
        color: var(--muted);
      }
      .error {
        color: var(--danger);
        white-space: normal;
      }
      input {
        flex: 1;
        min-width: 0;
        padding: 0.25rem 0.4rem;
        border: 1px solid var(--border);
        border-radius: 6px;
        background: var(--card);
        color: var(--fg);
        font: inherit;
      }
      button {
        padding: 0;
        background: none;
        color: var(--accent);
        border: 0;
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

  private readonly asking = new Asking(this);

  @state() private status: AssistantKeyStatus | null = null;
  @state() private typed = '';

  override connectedCallback() {
    super.connectedCallback();
    this.status = knownOf(this.app).key ?? null;
    void this.ask(this.app.assistantKey);
  }

  // Every request answers with the current status.
  private async ask(asked: () => Promise<AssistantKeyStatus>) {
    await this.asking.run(async () => {
      const status = await asked();
      this.status = status;
      knownOf(this.app).key = status;
      this.typed = '';
    });
  }

  private readonly save = (e: Event) => {
    e.preventDefault();
    const key = this.typed;
    if (key.trim() === '') return;
    void this.ask(async () => await this.app.setAssistantKey({ key }));
  };

  override render() {
    const status = this.status;
    if (status === null) {
      return html`<span class="muted"
        >${this.asking.refused ?? 'Asking the app…'}</span
      >`;
    }
    if (status.source === 'saved') {
      return html`
        <div class="row">
          <span>API key saved</span>
          <button
            ?disabled=${this.asking.busy}
            @click=${() => {
              void this.ask(this.app.removeAssistantKey);
            }}
          >
            Remove
          </button>
        </div>
        ${this.renderError()}
      `;
    }
    return html`
      <form class="row" @submit=${this.save}>
        <input
          type="password"
          aria-label="Anthropic API key"
          placeholder="Anthropic API key"
          autocomplete="off"
          .value=${this.typed}
          @input=${(e: Event) => {
            this.typed = valueOf(e);
          }}
        />
        <button
          type="submit"
          ?disabled=${this.asking.busy || this.typed.trim() === ''}
        >
          Save
        </button>
      </form>
      ${
        status.source === 'environment'
          ? html`<span class="muted"
              >Using the environment's key until then</span
            >`
          : html`<span class="muted">Kept in the system's key store</span>`
      }
      ${this.renderError()}
    `;
  }

  private renderError() {
    return this.asking.refused === null
      ? null
      : html`<span class="error">${this.asking.refused}</span>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-assistant-key': AssistantKeyElement;
  }
}
