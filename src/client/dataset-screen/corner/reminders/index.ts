import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';

import {
  cornerListStyles,
  scrollbarInMargin
} from '@/client/common/components/corner-panel/list-styles';
import {
  cornerToolStyles,
  modeSwitch
} from '@/client/common/components/corner-panel/tools';
import { appState } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import { targetOf } from '@/client/common/state/corner/reminders';
import type { ReminderPlaces } from '@/client/common/state/corner/reminders';
import type { Reminder } from '@/shared/types';

import { listed, openCount } from './helpers';

import './form';
import './row';

// It shows every open Reminder, newest first, each with its targets. Each
// target is a line that goes to it (`go`, from its row). The switch in the bar
// adds the done Reminders, dim. Each row has its edit, done and delete. A new
// Reminder starts in a modal. The menus of a card, the Scan viewer and the
// Photo viewer start one. Add reminder in the bar starts one on nothing. The
// foot counts them. This is a tab of the corner panel, with the same bar and row
// buttons as the Volumes tab. A move out of the tab drops the draft.
@customElement('sl-reminders')
class RemindersElement extends SignalWatcher(LitElement) {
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

      /* Without a filter, Add reminder is at the end of the bar. */
      .bar button.add {
        margin-left: auto;
      }

      /* The list has the width of the bar and the foot. So the lines between
         the rows are in line with the lines under the bar and over the foot.
         The list goes down to the line over the foot, as in Volumes. */
      ul {
        margin: 0;
        ${scrollbarInMargin}
      }

      li {
        padding: 0.75rem 0;
        border-bottom: 1px solid var(--border);
      }

      /* The line over the foot is under the last row. */
      li:last-child {
        border-bottom: 0;
      }

      li.done {
        opacity: 0.55;
      }

      .foot p {
        margin: 0;
        color: var(--muted);
        font-size: 0.85rem;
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

  private loaded() {
    const all = this.state.reminders.all.get();
    return Array.isArray(all) ? all : null;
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
    const { reminders } = this.state;
    return html`<sl-reminder-form
      heading="Add a reminder"
      .lines=${placeLines(places)}
      .write=${async (text: string) => await reminders.remind(text, targetOf(places))}
      @closed=${() => {
        reminders.draft(null);
      }}
    ></sl-reminder-form>`;
  }

  private renderModes() {
    return modeSwitch('Reminders shown', [
      {
        label: 'Open',
        pressed: !this.showDone,
        pick: () => {
          this.showDone = false;
        }
      },
      {
        label: 'All',
        pressed: this.showDone,
        pick: () => {
          this.showDone = true;
        }
      }
    ]);
  }

  private renderFoot() {
    const all = this.loaded();
    if (all === null || all.length === 0) return nothing;
    const open = openCount(all) ?? 0;
    return html`<div class="foot">
      <p>${open} open · ${all.length - open} done</p>
    </div>`;
  }

  override render() {
    return html`
      <div class="bar">
        ${this.renderModes()}
        <button
          class="add"
          @click=${() => {
            this.state.reminders.draft({ person: null, image: null });
          }}
        >
          Add reminder…
        </button>
      </div>
      ${this.renderBody()} ${this.renderFoot()} ${this.renderDraft()}
    `;
  }
}

// The Photo, or the Selected person and the Image of the Scan viewer while it
// is open.
function placeLines(places: ReminderPlaces) {
  if ('photo' in places) return [places.photo.header];
  const { person, image } = places;
  return [person, image].flatMap((p) => (p === null ? [] : [p.header]));
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-reminders': RemindersElement;
  }
}
