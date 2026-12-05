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
import type { CitationRow } from '@/shared/types';

// The edit of the text of a source, in a modal over everything. For an Entry,
// the edit changes the text for all its Citations (ADR-0026). For another
// Citation, it changes only its own text. The field grows with each line. Enter
// adds a line, and ⌘Enter saves. Save, Cancel, Esc and a press on the scrim
// send `closed`.
@customElement('sl-source-text-form')
class SourceTextFormElement extends LitElement {
  static override styles = [
    focusRingStyles,
    formStyles,
    dialogStyles,
    formDialogStyles,
    css`
      /* The modal has the width of the Reminder form, because a text can be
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

  @consume({ context: appState }) private readonly state!: AppState;

  private readonly asking = new Asking(this);

  @property({ attribute: false }) citation!: CitationRow;

  @state() private text = '';

  constructor() {
    super();
    markModal(this);
  }

  override connectedCallback() {
    super.connectedCallback();
    this.text = this.citation.text ?? '';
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
    const saved = await this.asking.run(() =>
      this.state.viewer.retext(this.citation.id, text)
    );
    if (saved) this.close();
  }

  override render() {
    const shared = this.citation.entryId !== null;
    return formDialog({
      title: 'Edit text',
      close: () => {
        this.close();
      },
      save: () => {
        void this.save();
      },
      enterSaves: (e) => e.metaKey || e.ctrlKey,
      fields: html`
        <textarea
          aria-label="Text"
          .value=${this.text}
          @input=${(e: Event) => {
            this.text = (e.target as HTMLTextAreaElement).value;
          }}
        ></textarea>
        ${shared ? html`<p>Everyone in the entry shares this text.</p>` : nothing}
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
    'sl-source-text-form': SourceTextFormElement;
  }
}
