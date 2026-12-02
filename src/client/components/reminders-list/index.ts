import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';

import { appState } from '@/client/state';
import type { AppState } from '@/client/state';
import type { Reminder } from '@/common/types';

import { cornerListStyles } from '../corner-panel/list-styles';
import { listed } from './helpers';

import './add';
import './row';

// The only place of the Reminders. It shows every open Reminder, newest first,
// each with its targets. Each target is a line that goes to it (`go`, from its
// row). Show done adds the done Reminders, dim. Each row has its edit, done and
// delete. A new Reminder starts at the top. It comes from the menu of a card or
// of the Scan viewer, or from Add reminder under the list for a Reminder on
// nothing. This is a tab of the corner panel. A move out of the tab drops the
// draft.
@customElement('sl-reminders-list')
class RemindersListElement extends SignalWatcher(LitElement) {
  static override styles = [
    cornerListStyles,
    css`
      li {
        padding: 0.45rem 0.75rem;
        border-radius: 6px;
      }

      li.done {
        opacity: 0.55;
      }

      sl-reminder-add {
        flex: none;
        margin-bottom: 0.75rem;
      }
    `
  ];

  @consume({ context: appState }) private readonly state!: AppState;

  @state() private showDone = false;

  override connectedCallback() {
    super.connectedCallback();
    this.state.reminders.load();
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.state.reminders.draft(null);
  }

  private renderList(all: Reminder[]) {
    const rows = listed(all, this.showDone);
    if (rows.length === 0) {
      const none = this.showDone ? 'No Reminders.' : 'No open Reminders.';
      return html`<p class="muted">${none}</p>`;
    }
    return html`<ul>
      ${repeat(
        rows,
        (r) => r.id,
        (r) =>
          html`<li class=${r.done === null ? '' : 'done'}>
            <sl-reminder-row .reminder=${r}></sl-reminder-row>
          </li>`
      )}
    </ul>`;
  }

  private renderBody() {
    const all = this.state.reminders.all.get();
    if (all === null) return html`<p class="muted">Loading…</p>`;
    if (all === 'failed') {
      return html`<p class="muted">Couldn't load the Reminders.</p>`;
    }
    return this.renderList(all);
  }

  private renderDraft() {
    const places = this.state.reminders.drafting.get();
    if (places === null) return nothing;
    return html`<sl-reminder-add .places=${places}></sl-reminder-add>`;
  }

  // Starts a Reminder on nothing. It does not show while a draft is open.
  private renderAdd() {
    if (this.state.reminders.drafting.get() !== null) return nothing;
    return html`<button
      class="toggle"
      @click=${() => {
        this.state.reminders.draft({ person: null, image: null });
      }}
    >
      Add reminder…
    </button>`;
  }

  private renderShowDone() {
    const all = this.state.reminders.all.get();
    const done = Array.isArray(all)
      ? all.filter((r) => r.done !== null).length
      : 0;
    if (done === 0) return nothing;
    return html`<button
      class="toggle"
      aria-pressed=${this.showDone ? 'true' : 'false'}
      @click=${() => {
        this.showDone = !this.showDone;
      }}
    >
      ${this.showDone ? 'Hide done' : `Show done (${done})`}
    </button>`;
  }

  override render() {
    return html`${this.renderDraft()} ${this.renderBody()}
      <div class="actions">${this.renderAdd()} ${this.renderShowDone()}</div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-reminders-list': RemindersListElement;
  }
}
