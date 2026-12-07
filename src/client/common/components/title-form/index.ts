import { css, html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import { Asking } from '@/client/common/data/asking';
import { dialogStyles } from '@/client/common/ui/dialog-styles';
import { fitHeight } from '@/client/common/ui/fit-height';
import { focusRingStyles } from '@/client/common/ui/focus-ring';
import { formDialog, formDialogStyles } from '@/client/common/ui/form-dialog';
import { formStyles } from '@/client/common/ui/form-styles';
import { markModal } from '@/client/common/ui/modals';

export interface PhotoTexts {
  title: string | null;
  description: string | null;
}

// The title and the description of a Photo, in a modal over everything
// (ADR-0045). The title is one line. The description grows with each line.
// In the description, Enter adds a line and ⌘Enter saves. An empty field
// means no text. Save gives the texts to `write`. Cancel, Esc and a press on
// the scrim send `closed`, and so does a done write.
@customElement('sl-title-form')
class TitleFormElement extends LitElement {
  static override styles = [
    focusRingStyles,
    formStyles,
    dialogStyles,
    formDialogStyles,
    css`
      dialog.dialog {
        width: min(30rem, calc(100vw - 2rem));
        max-width: none;
      }

      label.area {
        align-items: start;
      }

      label.area span {
        padding-top: 0.3rem;
      }

      /* The field grows with its text (fitHeight), up to a third of the
         window. */
      textarea {
        display: block;
        width: 100%;
        box-sizing: border-box;
        min-height: 5rem;
        max-height: 33vh;
        padding: 0.25rem 0.4rem;
        border: 1px solid var(--border);
        border-radius: 6px;
        background: var(--card);
        color: var(--fg);
        font: inherit;
        resize: none;
        overflow-y: auto;
      }
    `
  ];

  private readonly asking = new Asking(this);

  @property({ attribute: false }) texts: PhotoTexts = {
    title: null,
    description: null
  };

  @property({ attribute: false }) write!: (
    texts: PhotoTexts
  ) => Promise<unknown>;

  @state() private typedTitle = '';
  @state() private typedDescription = '';

  constructor() {
    super();
    markModal(this);
  }

  override connectedCallback() {
    super.connectedCallback();
    this.typedTitle = this.texts.title ?? '';
    this.typedDescription = this.texts.description ?? '';
  }

  // The dialog opens in a microtask (formDialog). The description has no
  // height before that, so the first fit comes after the open.
  override firstUpdated() {
    queueMicrotask(() => {
      fitHeight(this.renderRoot);
      this.renderRoot.querySelector('input')?.focus();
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
    const title = this.typedTitle.trim();
    const description = this.typedDescription.trim();
    const saved = await this.asking.run(() =>
      this.write({
        title: title === '' ? null : title,
        description: description === '' ? null : description
      })
    );
    if (saved) this.close();
  }

  override render() {
    const { busy, refused } = this.asking;
    return formDialog({
      title: 'Title of the photo',
      close: () => {
        this.close();
      },
      save: () => {
        void this.save();
      },
      enterSaves: (e) =>
        !(e.target instanceof HTMLTextAreaElement) || e.metaKey || e.ctrlKey,
      fields: html`
        <label>
          <span>Title</span>
          <input
            placeholder="For example, Grandma's 50th birthday"
            .value=${this.typedTitle}
            @input=${(e: Event) => {
              this.typedTitle = (e.target as HTMLInputElement).value;
            }}
          />
        </label>
        <label class="area">
          <span>Description</span>
          <textarea
            .value=${this.typedDescription}
            @input=${(e: Event) => {
              this.typedDescription = (e.target as HTMLTextAreaElement).value;
            }}
          ></textarea>
        </label>
        ${refused === null ? nothing : html`<p class="error">${refused}</p>`}
      `,
      actions: html`
        <button
          ?disabled=${busy}
          @click=${() => {
            this.close();
          }}
        >
          Cancel
        </button>
        <button
          class="primary"
          ?disabled=${busy}
          @click=${() => {
            void this.save();
          }}
        >
          ${busy ? 'Saving…' : 'Save'}
        </button>
      `
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-title-form': TitleFormElement;
  }
}
