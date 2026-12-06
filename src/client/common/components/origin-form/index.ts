import { css, html, LitElement, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';

import { Asking } from '@/client/common/data/asking';
import { dialogStyles } from '@/client/common/ui/dialog-styles';
import { focusRingStyles } from '@/client/common/ui/focus-ring';
import { formDialog, formDialogStyles } from '@/client/common/ui/form-dialog';
import { formStyles } from '@/client/common/ui/form-styles';
import { markModal } from '@/client/common/ui/modals';

import '@/client/common/components/line-field';

// The Origin of one or more Photos, in a modal over everything (ADR-0044). The
// field starts with `origin` and suggests the Origins of the dataset. An empty
// field means no Origin. The step button (`step`, Save by default) gives the
// title to `write`, or null for an empty field. Cancel, Esc and a press on the
// scrim send `closed`, and so does a done write.
@customElement('sl-origin-form')
class OriginFormElement extends LitElement {
  static override styles = [
    focusRingStyles,
    formStyles,
    dialogStyles,
    formDialogStyles,
    css`
      dialog.dialog {
        width: min(24rem, calc(100vw - 2rem));
      }

      p.note {
        margin: 0;
        color: var(--muted);
        font-size: 0.85rem;
      }
    `
  ];

  private readonly asking = new Asking(this);

  @property() heading = 'Origin';
  @property() step = 'Save';
  @property() origin = '';
  @property({ attribute: false }) origins: readonly string[] = [];
  @property({ attribute: false }) write!: (
    origin: string | null
  ) => Promise<unknown>;

  constructor() {
    super();
    markModal(this);
  }

  // The dialog opens in a microtask (formDialog).
  override firstUpdated() {
    queueMicrotask(() => {
      this.renderRoot.querySelector<HTMLElement>('sl-line-field')?.focus();
    });
  }

  // Not during a save, because a refusal would have no place to show.
  private close() {
    if (!this.asking.busy) this.dispatchEvent(new Event('closed'));
  }

  private async save() {
    const title = this.origin.trim();
    const saved = await this.asking.run(() =>
      this.write(title === '' ? null : title)
    );
    if (saved) this.close();
  }

  override render() {
    const { busy, refused } = this.asking;
    return formDialog({
      title: this.heading,
      close: () => {
        this.close();
      },
      save: () => {
        void this.save();
      },
      fields: html`
        <sl-line-field
          label="Origin"
          placeholder="For example, Uncle's photo album"
          .value=${this.origin}
          .suggestions=${this.origins}
          @input=${(e: Event) => {
            this.origin = (e.target as HTMLInputElement).value;
          }}
        ></sl-line-field>
        <p class="note">Where the photo came from. Leave it empty for none.</p>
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
          ${busy ? 'Saving…' : this.step}
        </button>
      `
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-origin-form': OriginFormElement;
  }
}
