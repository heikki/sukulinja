import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';

import { ApiError } from '@/client/shared/data/dataset-api';
import { appState } from '@/client/shared/state';
import type { AppState } from '@/client/shared/state';
import type { Change, ChangeOn } from '@/common/types';

import '@/client/shared/components/ask';

import type { Ask } from '@/client/shared/components/ask';
import { cornerListStyles } from '@/client/shared/components/corner-panel/list-styles';

import { byDay, doneLabel, leadsTo, timeLabel, whereLabel } from './helpers';

export type ChangePickEvent = CustomEvent<ChangeOn>;

// Every Change of the dataset, newest first, by day. Each row has the time, the
// action (and if the assistant did it), the person and the location. A click on
// a Change with a target sends `pick`. A Change on nothing shows, but a pick is
// not possible. Clear forgets all of them, after a confirm. This is a tab of
// the corner panel.
@customElement('sl-changes-list')
class ChangesListElement extends SignalWatcher(LitElement) {
  static override styles = [
    cornerListStyles,
    css`
      h3 {
        margin: 0.5rem 0 0.15rem;
        color: var(--muted);
        font-size: 0.8rem;
        font-weight: 500;
      }

      h3:first-child {
        margin-top: 0;
      }

      ul.day {
        flex: none;
        overflow: visible;
        margin-bottom: 0.25rem;
      }

      /* Scrolls between the heading and the foot of the panel. Its rows go
         to the edges of the panel, as the rows of a list do. */
      .days {
        flex: 1;
        min-height: 0;
        overflow: hidden auto;
        margin: 0 -0.75rem 0.75rem;
        padding: 0 0.75rem;
      }

      .time {
        color: var(--muted);
        font-variant-numeric: tabular-nums;
        margin-right: 0.5rem;
      }

      .via {
        color: var(--muted);
        font-size: 0.85em;
        margin-left: 0.4rem;
      }
    `
  ];

  @consume({ context: appState }) private readonly state!: AppState;

  @state() private asking: null | 'open' | 'clearing' | { refused: string } =
    null;

  override connectedCallback() {
    super.connectedCallback();
    this.state.changes.load();
  }

  private renderRow(change: Change) {
    const persons = this.state.tree.people.get().persons;
    const to = leadsTo(change);
    return html`<li>
      <button
        class="row"
        ?disabled=${to === null}
        @click=${() => {
          if (to === null) return;
          this.dispatchEvent(new CustomEvent('pick', { detail: to }));
        }}
      >
        <span class="text"
          ><span class="time">${timeLabel(change.at)}</span>${doneLabel(
            change.what
          )}${
            change.via === 'assistant'
              ? html`<span class="via">via assistant</span>`
              : nothing
          }</span
        >
        <span class="on">${whereLabel(change, persons)}</span>
      </button>
    </li>`;
  }

  private renderBody() {
    const all = this.state.changes.all.get();
    if (all === null) return html`<p class="muted">Loading…</p>`;
    if (all === 'failed') {
      return html`<p class="muted">Couldn't load the Changes.</p>`;
    }
    if (all.length === 0) {
      return html`<p class="muted">Nothing done here yet.</p>`;
    }
    return html`<div class="days">
      ${byDay(all).map(
        (d) =>
          html`<h3>${d.day}</h3>
            <ul class="day">
              ${d.changes.map((c) => this.renderRow(c))}
            </ul>`
      )}
    </div>`;
  }

  private async clear() {
    this.asking = 'clearing';
    try {
      await this.state.changes.clear();
      this.asking = null;
    } catch (err) {
      if (!(err instanceof ApiError)) {
        this.asking = null;
        throw err;
      }
      this.asking = { refused: err.message };
    }
  }

  private renderClear() {
    const all = this.state.changes.all.get();
    if (!Array.isArray(all) || all.length === 0) return nothing;
    return html`<div class="actions">
      <button
        class="toggle"
        @click=${() => {
          this.asking = 'open';
        }}
      >
        Clear…
      </button>
    </div>`;
  }

  private renderDialog() {
    const asking = this.asking;
    if (asking === null) return nothing;
    const count = this.state.changes.all.get()?.length ?? 0;
    return html`<sl-ask
      .ask=${
        {
          title: 'Clear the Changes?',
          text:
            count === 1
              ? 'The one Change will be removed from the list. What it did stays done.'
              : `All ${count} Changes will be removed from the list. What they did stays done.`,
          step: 'Clear',
          tone: 'danger'
        } satisfies Ask
      }
      .busy=${asking === 'clearing' ? 'Clearing…' : null}
      .refused=${typeof asking === 'object' ? asking.refused : null}
      @cancel=${() => {
        this.asking = null;
      }}
      @confirm=${() => {
        void this.clear();
      }}
    ></sl-ask>`;
  }

  override render() {
    return html`${this.renderBody()} ${this.renderClear()}
    ${this.renderDialog()}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-changes-list': ChangesListElement;
  }
}
