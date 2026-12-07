import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';

import type { Ask } from '@/client/common/components/ask';
import {
  cornerListStyles,
  scrollbarInMargin
} from '@/client/common/components/corner-panel/list-styles';
import {
  cornerToolStyles,
  modeSwitch
} from '@/client/common/components/corner-panel/tools';
import { ApiError } from '@/client/common/data/dataset-api';
import { appState } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import type { Change, ChangeOn } from '@/shared/types';

import '@/client/common/components/ask';

import {
  byDay,
  changesSummary,
  doneLabel,
  leadsTo,
  shownChanges,
  timeLabel,
  whereLabel
} from './helpers';
import type { ChangeTopic } from './helpers';

export type ChangePickEvent = CustomEvent<ChangeOn>;

const TOPICS: Array<{ label: string; topic: ChangeTopic | null }> = [
  { label: 'All', topic: null },
  { label: 'People', topic: 'people' },
  { label: 'Sources', topic: 'sources' },
  { label: 'Photos', topic: 'photos' }
];

// Every Change of the dataset, newest first, by day. This is a tab of the
// corner panel, with the same bar and foot as the Reminders and Photos tabs.
//
// - The mode switch of the bar filters the Changes by their topic: the people,
//   the sources or the photos. _All_ also shows the Changes of the dataset as a
//   whole, such as the import.
// - Each row has the action, the time, and if the assistant did it. Under the
//   action are the person and the location. A row on a Photo also names the
//   title of the Photo, if any (ADR-0045). A click on a Change with a target
//   sends `pick`. A Change on nothing shows, but a pick is not possible.
// - The foot counts the Changes. Its _Clear…_ forgets all of them, after a
//   confirm.
@customElement('sl-changes')
class ChangesElement extends SignalWatcher(LitElement) {
  static override styles = [
    cornerListStyles,
    cornerToolStyles,
    css`
      /* A line under the bar, as the line over the foot. */
      .bar {
        margin-bottom: 0;
        padding-bottom: 0.75rem;
        border-bottom: 1px solid var(--border);
      }

      /* The text fills the list, so the foot stays at the bottom. */
      p.muted {
        flex: 1;
        margin-top: 0.75rem;
      }

      /* It scrolls between the line under the bar and the line over the foot. */
      .days {
        flex: 1;
        min-height: 0;
        overflow: hidden auto;
        ${scrollbarInMargin}
      }

      /* The day stays at the top while its Changes scroll under it. */
      h3 {
        position: sticky;
        top: 0;
        z-index: 1;
        margin: 0;
        padding: 0.75rem 0 0.3rem;
        background: var(--card);
        color: var(--muted);
        font-size: 0.7rem;
        font-weight: 500;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        box-shadow: inset 0 -1px 0 var(--border);
      }

      /* The list has the width of the bar and the foot. So the lines between
         the rows are in line with the lines under the bar and over the foot. */
      ul.day {
        flex: none;
        overflow: visible;
        margin: 0;
      }

      li {
        border-bottom: 1px solid color-mix(in srgb, var(--fg) 6%, transparent);
      }

      li:last-child {
        border-bottom: 0;
      }

      /* The row has no background on hover. Its action gets the accent. */
      button.row {
        gap: 0.15rem;
        padding: 0.55rem 0;
        border-radius: 0;
      }

      button.row:hover {
        background: none;
      }

      button.row:enabled:hover .text {
        color: var(--accent);
      }

      .head {
        display: flex;
        align-items: baseline;
        gap: 0.5rem;
      }

      .head .text {
        flex: 1;
        min-width: 0;
      }

      .chip {
        flex: none;
        margin-left: 0;
        color: var(--muted);
        font-size: 0.75rem;
      }

      .time {
        flex: none;
        color: var(--muted);
        font-size: 0.8rem;
        font-variant-numeric: tabular-nums;
      }

      .on {
        overflow-wrap: anywhere;
      }

      .foot p {
        margin: 0 auto 0 0;
        color: var(--muted);
        font-size: 0.85rem;
      }

      /* Clear looks like a link, so the foot stays one line high. */
      button.link {
        padding: 0;
        border: 0;
        background: none;
        color: var(--accent);
        font-size: 0.85rem;
      }

      button.link:hover {
        text-decoration: underline;
      }
    `
  ];

  @consume({ context: appState }) private readonly state!: AppState;

  @state() private topic: ChangeTopic | null = null;

  @state() private asking: null | 'open' | 'clearing' | { refused: string } =
    null;

  override connectedCallback() {
    super.connectedCallback();
    this.state.changes.load();
    this.state.photos.load();
  }

  private loaded() {
    const all = this.state.changes.all.get();
    return Array.isArray(all) ? all : null;
  }

  // The titles of the Photos, by their id.
  private photoTitles() {
    const all = this.state.photos.all.get();
    return new Map(
      (Array.isArray(all) ? all : []).flatMap((p) =>
        p.title === null ? [] : [[p.id, p.title] as const]
      )
    );
  }

  private renderRow(change: Change, titles: Map<number, string>) {
    const persons = this.state.tree.people.get().persons;
    const to = leadsTo(change);
    const where = whereLabel(change, persons, titles);
    return html`<li>
      <button
        class="row"
        ?disabled=${to === null}
        @click=${() => {
          if (to === null) return;
          this.dispatchEvent(new CustomEvent('pick', { detail: to }));
        }}
      >
        <span class="head"
          ><span class="text">${doneLabel(change.what)}</span>${
            change.via === 'assistant'
              ? html`<span class="chip">via assistant</span>`
              : nothing
          }<span class="time">${timeLabel(change.at)}</span></span
        >
        ${where === '' ? nothing : html`<span class="on">${where}</span>`}
      </button>
    </li>`;
  }

  private renderModes() {
    const all = this.loaded();
    return modeSwitch(
      'Changes shown',
      TOPICS.map((t) => ({
        label: t.label,
        pressed: this.topic === t.topic,
        pick: () => {
          this.topic = t.topic;
        }
      })),
      all === null || all.length === 0
    );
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
    const shown = shownChanges(all, this.topic);
    if (shown.length === 0) {
      return html`<p class="muted">No Changes of this kind.</p>`;
    }
    const titles = this.photoTitles();
    return html`<div class="days">
      ${byDay(shown).map(
        (d) =>
          html`<h3>${d.day}</h3>
            <ul class="day">
              ${d.changes.map((c) => this.renderRow(c, titles))}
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

  private renderFoot() {
    const all = this.loaded();
    if (all === null || all.length === 0) return nothing;
    const shown = shownChanges(all, this.topic).length;
    return html`<div class="foot">
      <p>${changesSummary(shown, all.length)}</p>
      <button
        class="link"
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
    return html`<div class="bar">${this.renderModes()}</div>
      ${this.renderBody()} ${this.renderFoot()} ${this.renderDialog()}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-changes': ChangesElement;
  }
}
