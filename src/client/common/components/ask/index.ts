import { css, html, LitElement, nothing } from 'lit';
import { customElement, property, query } from 'lit/decorators.js';

import { dialogStyles } from '@/client/common/ui/dialog-styles';
import { dragModal, dragRowStyles } from '@/client/common/ui/drag-modal';
import { focusRingStyles } from '@/client/common/ui/focus-ring';
import { keepPointer } from '@/client/common/ui/keep-pointer';
import { markModal } from '@/client/common/ui/modals';
import type { Point } from '@/client/common/ui/pan-zoom';

// A step that needs a confirm first. It has a title and a text about the step
// (text, or a template for a word in bold). The text is optional when the title
// is sufficient. The button of the step has the colour of `tone`: red when the
// step removes data permanently, else the accent.
export interface Ask {
  title: string;
  text?: unknown;
  step: string;
  tone: 'danger' | 'primary';
}

// Asks before a step, as a modal over everything.
//
// - Cancel and the step are side by side. Cancel has the focus, so Enter alone
//   never does the step.
// - Without `at`, the ask is in the centre of the window. With `at`, it is at
//   the location of the menu that asked, inside its positioned element. The
//   window under it is not dim.
// - Cancel, Esc or a press outside send `cancel`. That press goes no further.
//   The step button sends `confirm`.
// - While `busy` names the current work on the step button, neither button is
//   available. `refused` gives the reason for the failure of the last step.
// - ←/→ move between the buttons, and Tab stays on them.
// - A drag of the title moves the ask (drag-modal.ts).
@customElement('sl-ask')
class AskElement extends LitElement {
  static override styles = [
    focusRingStyles,
    dialogStyles,
    dragRowStyles,
    css`
      /* The location of the menu is relative to its parent element. */
      :host {
        position: absolute;
        top: 0;
        left: 0;
      }

      /* The same card that a modal uses (dialog-styles.ts). The dialog
         puts it in the centre and gives it only the width it needs. A short
         question still gets a wide card. */
      dialog.dialog {
        width: max-content;
        min-width: min(17rem, calc(100vw - 2rem));
        max-width: min(22rem, calc(100vw - 2rem));
        margin: auto;
        padding: 0;
        color: var(--fg);
        cursor: auto;
      }

      dialog::backdrop {
        background: none;
      }

      dialog.dialog.placed {
        margin: 0;
      }

      /* The padding of the card, inside the dialog, is the same as in a form
         (form-dialog.ts). A press on the card is never a press on the
         backdrop. */
      .card {
        padding: 1.1rem 1.25rem;
        outline: none;
      }

      /* With no text under it, the title keeps the space that the text
         paragraph gives above the buttons. */
      dialog h2.alone {
        margin-bottom: 1.2rem;
      }

      dialog p.refused {
        max-height: 6.5rem;
        overflow-y: auto;
        overflow-wrap: anywhere;
        color: var(--danger);
        -webkit-user-select: text;
      }
    `
  ];

  @property({ attribute: false }) ask: Ask | null = null;
  @property({ attribute: false }) at: Point | null = null;
  @property({ attribute: false }) busy: string | null = null;
  @property({ attribute: false }) refused: string | null = null;

  @query('dialog') private readonly dialog!: HTMLDialogElement | null;

  constructor() {
    super();
    markModal(this, () => this.ask !== null);
  }

  override connectedCallback() {
    super.connectedCallback();
    keepPointer(this);
    this.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('blur', this.onBlur);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('blur', this.onBlur);
  }

  override updated() {
    const { dialog } = this;
    if (dialog === null) return;
    if (!dialog.open) {
      dialog.showModal();
      this.buttons()[0]?.focus();
    }
    // While its buttons are off during busy, the focus stays in it. So it still
    // gets its keys.
    if (this.busy !== null) {
      this.renderRoot.querySelector<HTMLElement>('.card')?.focus();
    }
    const at = this.placed(dialog);
    if (at === null) return;
    dialog.style.left = `${at.x}px`;
    dialog.style.top = `${at.y}px`;
  }

  // The ask moves in from each edge that it would cross in the window. It is
  // null in the centre.
  private placed(dialog: HTMLDialogElement): Point | null {
    const { at } = this;
    const box = this.offsetParent?.getBoundingClientRect();
    if (at === null || box === undefined) return null;
    const x = Math.min(at.x, box.width - dialog.offsetWidth - 4);
    const y = Math.min(at.y, box.height - dialog.offsetHeight - 4);
    return { x: box.left + Math.max(4, x), y: box.top + Math.max(4, y) };
  }

  private buttons() {
    return [...this.renderRoot.querySelectorAll('button')];
  }

  private readonly cancel = () => {
    if (this.busy !== null) return;
    this.dispatchEvent(new CustomEvent('cancel'));
  };

  private readonly confirm = () => {
    if (this.busy !== null) return;
    this.dispatchEvent(new CustomEvent('confirm'));
  };

  // A press outside the card goes to the dialog itself, over its backdrop.
  private readonly onClick = (e: MouseEvent) => {
    if (e.target === this.dialog) this.cancel();
  };

  // Esc in the dialog sends a request, as Cancel does, and does not close it.
  private readonly onCancel = (e: Event) => {
    e.preventDefault();
    this.cancel();
  };

  // The browser can close it anyway, as on a second Esc. While busy, it shows
  // again. Else the close counts as Cancel.
  private readonly onClose = () => {
    if (!this.isConnected || this.ask === null) return;
    if (this.busy === null) this.cancel();
    else this.dialog?.showModal();
  };

  private readonly onBlur = () => {
    if (this.at !== null) this.cancel();
  };

  // The ask marks every key that it handles. Else the element under it also
  // acts on Esc and the arrows, the popover under it closes, and WKWebView
  // sends the keys to macOS, which beeps.
  private readonly onKeyDown = (e: KeyboardEvent) => {
    const buttons = this.buttons();
    const at = buttons.findIndex((b) => b === this.shadowRoot?.activeElement);
    const moves: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: 0,
      ArrowUp: 0,
      Tab: e.shiftKey ? -1 : 1
    };
    const by = moves[e.key];
    if (e.key !== 'Escape' && by === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    if (by === undefined) {
      this.cancel();
      return;
    }
    const n = buttons.length;
    buttons[(at + by + n) % n]?.focus();
  };

  override render() {
    if (this.ask === null) return nothing;
    const { title, text, step, tone } = this.ask;
    const busy = this.busy !== null;
    return html`<dialog
      class=${this.at === null ? 'dialog' : 'dialog placed'}
      role="alertdialog"
      aria-labelledby="title"
      aria-describedby=${text === undefined ? nothing : 'text'}
      @click=${this.onClick}
      @cancel=${this.onCancel}
      @close=${this.onClose}
    >
      <div class="card" tabindex="-1">
        <h2
          id="title"
          class=${text === undefined ? 'drag-row alone' : 'drag-row'}
          @pointerdown=${dragModal}
        >
          ${title}
        </h2>
        ${text === undefined ? nothing : html`<p id="text">${text}</p>`}
        ${
          this.refused === null
            ? nothing
            : html`<p class="refused" role="alert">${this.refused}</p>`
        }
        <div class="actions">
          <button ?disabled=${busy} @click=${this.cancel}>Cancel</button>
          <button class=${tone} ?disabled=${busy} @click=${this.confirm}>
            ${this.busy ?? step}
          </button>
        </div>
      </div>
    </dialog>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-ask': AskElement;
  }
}
