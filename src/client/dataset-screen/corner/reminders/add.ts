import { consume } from '@lit/context';
import { html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import { Asking } from '@/client/common/data/asking';
import { appState } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import { targetOf } from '@/client/common/state/corner/reminders';
import type { ReminderPlaces } from '@/client/common/state/corner/reminders';
import { focusRingStyles } from '@/client/common/ui/focus-ring';
import { keepTyping } from '@/client/common/ui/typing';

import { reminderStyles } from './styles';

// Its targets are in muted lines: the Selected person, and the Image of the
// Scan viewer while it is open. A Reminder on nothing has no lines. Then comes
// its text. Save writes it. Save and Cancel both end the draft.
@customElement('sl-reminder-add')
class ReminderAddElement extends LitElement {
  static override styles = [focusRingStyles, reminderStyles];

  @consume({ context: appState }) private readonly state!: AppState;

  private readonly asking = new Asking(this);

  @property({ attribute: false }) places!: ReminderPlaces;

  @state() private text = '';

  override firstUpdated() {
    this.renderRoot.querySelector('textarea')?.focus();
  }

  private readonly stop = () => {
    this.state.reminders.draft(null);
  };

  private async save() {
    if (this.text.trim() === '') return;
    const on = targetOf(this.places);
    const saved = await this.asking.run(() =>
      this.state.reminders.remind(this.text, on)
    );
    if (saved) this.stop();
  }

  private renderPlaces() {
    const { person, image } = this.places;
    if (person === null && image === null) return nothing;
    return html`<div class="lines">
      ${person === null ? nothing : html`<div>${person.header}</div>`}
      ${image === null ? nothing : html`<div>${image.header}</div>`}
    </div>`;
  }

  override render() {
    return html`
      ${this.renderPlaces()}
      <textarea
        aria-label="New reminder"
        placeholder="What to come back to…"
        .value=${this.text}
        @keydown=${keepTyping}
        @input=${(e: Event) => {
          this.text = (e.target as HTMLTextAreaElement).value;
        }}
      ></textarea>
      <div class="buttons end">
        <button ?disabled=${this.asking.busy} @click=${this.stop}>
          Cancel
        </button>
        <button
          class="primary"
          ?disabled=${this.asking.busy || this.text.trim() === ''}
          @click=${() => {
            void this.save();
          }}
        >
          ${this.asking.busy ? 'Saving…' : 'Save'}
        </button>
      </div>
      ${this.asking.refused === null ? nothing : html`<p class="error">${this.asking.refused}</p>`}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-reminder-add': ReminderAddElement;
  }
}
