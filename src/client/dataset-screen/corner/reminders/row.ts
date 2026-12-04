import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import {
  actButton,
  cornerToolStyles,
  TRASH_ICON
} from '@/client/common/components/corner-panel/tools';
import { Asking } from '@/client/common/data/asking';
import { appState } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import { isStale } from '@/client/common/state/on';
import { focusRingStyles } from '@/client/common/ui/focus-ring';
import type { Reminder } from '@/shared/types';

import { onLines, renderLines } from './lines';
import { CHECK_ICON, reminderStyles } from './styles';

import './form';

// Its targets, and its text under them, as in the modal. A click on the text
// opens it in the modal. At the end of the row are Done and Delete. A refused action gives its
// reason.
@customElement('sl-reminder-row')
class ReminderRowElement extends SignalWatcher(LitElement) {
  static override styles = [focusRingStyles, cornerToolStyles, reminderStyles];

  @consume({ context: appState }) private readonly state!: AppState;

  private readonly asking = new Asking(this);

  @property({ attribute: false }) reminder!: Reminder;

  @state() private editing = false;

  private get reminders() {
    return this.state.reminders;
  }

  // The same modal that adds a Reminder, with its text and its target lines.
  private renderEditing() {
    if (!this.editing) return nothing;
    const { id, text } = this.reminder;
    return html`<sl-reminder-form
      heading="Change the reminder"
      .lines=${onLines(this.state, this.reminder).map((l) => l.text)}
      .text=${text}
      .write=${(typed: string) => this.reminders.change(id, { text: typed })}
      @closed=${() => {
        this.editing = false;
      }}
    ></sl-reminder-form>`;
  }

  // The check is pressed while it is done. A press marks it done, or open
  // again.
  private renderActs() {
    const { id, done } = this.reminder;
    const busy = this.asking.busy;
    return html`<div class="acts">
      ${actButton(
        'Done',
        CHECK_ICON,
        () => {
          void this.asking.run(() =>
            this.reminders.change(id, { done: done === null })
          );
        },
        {
          title: done === null ? 'Mark done' : 'Done. Press to open again.',
          pressed: done !== null,
          disabled: busy
        }
      )}
      ${actButton(
        'Delete',
        TRASH_ICON,
        () => {
          void this.asking.run(() => this.reminders.remove(id));
        },
        { kind: 'remove', disabled: busy }
      )}
    </div>`;
  }

  override render() {
    const { reminder } = this;
    const lines = renderLines(
      onLines(this.state, reminder),
      reminder.on !== null && isStale(reminder.on)
    );
    return html`
      <div class="row">
        <div class="body">
          ${lines}
          <button
            class="text"
            title="Edit"
            @click=${() => {
              this.asking.forget();
              this.editing = true;
            }}
          >
            <span>${reminder.text}</span>
          </button>
          ${
            this.asking.refused === null
              ? nothing
              : html`<p class="error">${this.asking.refused}</p>`
          }
        </div>
        ${this.renderActs()}
      </div>
      ${this.renderEditing()}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-reminder-row': ReminderRowElement;
  }
}
