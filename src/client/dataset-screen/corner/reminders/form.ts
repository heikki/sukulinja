import { css, html, LitElement, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';

import { Asking } from '@/client/common/data/asking';
import { dialogStyles } from '@/client/common/ui/dialog-styles';
import { fitHeight } from '@/client/common/ui/fit-height';
import { focusRingStyles } from '@/client/common/ui/focus-ring';
import { formDialog, formDialogStyles } from '@/client/common/ui/form-dialog';
import { formStyles } from '@/client/common/ui/form-styles';
import { markModal } from '@/client/common/ui/modals';

import { reminderLineStyles } from './styles';

// The text of a new or a changed Reminder, in a modal over everything. Its
// targets are in muted `lines` above the field. A Reminder on nothing has no
// lines. The field starts with `text` and grows with each line. Enter adds a
// line, and ⌘Enter saves. Save gives the text to `write`. Save, Cancel, Esc
// and a press on the scrim send `closed`.
@customElement('sl-reminder-form')
class ReminderFormElement extends LitElement {
  static override styles = [
    focusRingStyles,
    formStyles,
    dialogStyles,
    formDialogStyles,
    reminderLineStyles,
    css`
      /* The modal is wider than other forms, because a reminder can be
         long. The field has the full width of the modal, also while it is
         empty. */
      dialog.dialog {
        width: min(36rem, calc(100vw - 2rem));
        max-width: none;
      }

      /* The field grows with its text (fitHeight), up to half of the
         window. */
      textarea {
        display: block;
        width: 100%;
        box-sizing: border-box;
        min-height: 4.5rem;
        max-height: 50vh;
        padding: 0.4rem 0.5rem;
        border: 1px solid var(--border);
        border-radius: 6px;
        background: var(--bg);
        color: var(--fg);
        font: inherit;
        font-size: 0.9rem;
        resize: none;
        overflow-y: auto;
      }
    `
  ];

  private readonly asking = new Asking(this);

  @property() heading = '';
  @property({ attribute: false }) lines: string[] = [];
  @property() text = '';
  @property({ attribute: false }) write!: (text: string) => Promise<unknown>;

  constructor() {
    super();
    markModal(this);
  }

  // The dialog opens in a microtask (formDialog). The field has no height
  // before that, so the first fit comes after the open.
  override firstUpdated() {
    queueMicrotask(() => {
      fitHeight(this.renderRoot);
      this.renderRoot.querySelector('textarea')?.focus();
    });
  }

  override updated() {
    fitHeight(this.renderRoot);
  }

  // Not during a save, because a refusal would have no place to show.
  private close() {
    if (!this.asking.busy) this.dispatchEvent(new Event('closed'));
  }

  private async save() {
    const { text } = this;
    if (text.trim() === '') return;
    const saved = await this.asking.run(() => this.write(text));
    if (saved) this.close();
  }

  private renderLines() {
    if (this.lines.length === 0) return nothing;
    return html`<div class="lines">
      ${this.lines.map((line) => html`<div>${line}</div>`)}
    </div>`;
  }

  override render() {
    return formDialog({
      title: this.heading,
      close: () => {
        this.close();
      },
      save: () => {
        void this.save();
      },
      enterSaves: (e) => e.metaKey || e.ctrlKey,
      fields: html`
        ${this.renderLines()}
        <textarea
          aria-label="Reminder text"
          placeholder="What to come back to…"
          .value=${this.text}
          @input=${(e: Event) => {
            this.text = (e.target as HTMLTextAreaElement).value;
          }}
        ></textarea>
        ${
          this.asking.refused === null
            ? nothing
            : html`<p class="error">${this.asking.refused}</p>`
        }
      `,
      actions: html`
        <button
          ?disabled=${this.asking.busy}
          @click=${() => {
            this.close();
          }}
        >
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
      `
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-reminder-form': ReminderFormElement;
  }
}
