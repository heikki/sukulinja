import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import { Asking } from '@/client/common/data/asking';
import { appState } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import { dialogStyles } from '@/client/common/ui/dialog-styles';
import { fitHeight } from '@/client/common/ui/fit-height';
import { focusRingStyles } from '@/client/common/ui/focus-ring';
import { formDialog, formDialogStyles } from '@/client/common/ui/form-dialog';
import { formStyles } from '@/client/common/ui/form-styles';
import { markModal } from '@/client/common/ui/modals';
import { noteEditText } from '@/shared/notes';
import type { NoteRow } from '@/shared/types';

// A new note, or the edit of a note, in a modal over everything. With `note`
// null, the form adds a note to the person, or to the Fact of `factId`. The
// form edits a note in HTML as plain text. A save of a changed HTML note keeps
// its words and web addresses. It does not keep the bold text. The field grows
// with each line. Enter adds a line, and ⌘Enter saves. Save, Cancel, Esc and a
// press on the scrim send `closed`.
@customElement('sl-note-form')
class NoteFormElement extends LitElement {
  static override styles = [
    focusRingStyles,
    formStyles,
    dialogStyles,
    formDialogStyles,
    css`
      /* The same width as the form of the text of a source, because a note
         can be long. */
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
        min-height: 10rem;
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

  @consume({ context: appState }) private readonly state!: AppState;

  private readonly asking = new Asking(this);

  @property({ attribute: false }) note: NoteRow | null = null;
  @property({ attribute: false }) factId: number | null = null;
  // The name of the Fact of a new note, for the title: "birth".
  @property() factLabel = '';

  @state() private text = '';
  private first = '';

  constructor() {
    super();
    markModal(this);
  }

  override connectedCallback() {
    super.connectedCallback();
    this.first = this.note === null ? '' : noteEditText(this.note.text);
    this.text = this.first;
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

  // A save with no change keeps the stored text, also HTML.
  private async save() {
    const { note, text } = this;
    if (note !== null && text.trim() === this.first.trim()) {
      this.close();
      return;
    }
    const saved = await this.asking.run(async () => {
      if (note === null) await this.state.notes.add(this.factId, text);
      else await this.state.notes.edit(note.id, text);
    });
    if (saved) this.close();
  }

  private heading() {
    if (this.note !== null) return 'Edit note';
    return this.factLabel === '' ? 'Add note' : `Add note to ${this.factLabel}`;
  }

  // An edit of a shared note changes it for each record that points to it.
  private remarks() {
    if (this.note?.shared !== true) return nothing;
    return html`<p>
      Other records share this note. The edit changes it for them too.
    </p>`;
  }

  override render() {
    return formDialog({
      title: this.heading(),
      close: () => {
        this.close();
      },
      save: () => {
        void this.save();
      },
      enterSaves: (e) => e.metaKey || e.ctrlKey,
      fields: html`
        <textarea
          aria-label="Note"
          .value=${this.text}
          @input=${(e: Event) => {
            this.text = (e.target as HTMLTextAreaElement).value;
          }}
        ></textarea>
        ${this.remarks()}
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
          ?disabled=${this.asking.busy}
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
    'sl-note-form': NoteFormElement;
  }
}
