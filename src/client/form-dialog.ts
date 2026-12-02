import { css, html } from 'lit';
import type { TemplateResult } from 'lit';
import { ref } from 'lit/directives/ref.js';

// The dialogs with a press that started on their backdrop. Only a press that
// starts and ends there closes a dialog. So a drag out of a field does not
// close it.
const pressedOutside = new WeakSet<Element>();

// Shows the dialog as a modal after it is drawn and on the page. It is over
// everything, in the top layer, and the rest of the window is inert under it.
function showModal(el: Element | undefined) {
  if (!(el instanceof HTMLDialogElement)) return;
  queueMicrotask(() => {
    if (el.isConnected && !el.open) el.showModal();
  });
}

// A form in a modal: a scrim over the window and a card on it, with a title,
// its fields, then its buttons, as in New dataset. A press on the scrim sends
// `close`, as Cancel and Esc do. Presses on the card stay there. `keydown` gets
// the keys of the card.
export function formDialog(form: {
  title: string;
  close: () => void;
  keydown: (e: KeyboardEvent) => void;
  fields: unknown;
  actions: unknown;
}): TemplateResult {
  return html`<dialog
    class="dialog"
    aria-labelledby="form-title"
    ${ref(showModal)}
    @keydown=${form.keydown}
    @cancel=${(e: Event) => {
      e.preventDefault();
      form.close();
    }}
    @mousedown=${(e: MouseEvent) => {
      const dialog = e.currentTarget as Element;
      if (e.target === dialog) pressedOutside.add(dialog);
      else pressedOutside.delete(dialog);
    }}
    @click=${(e: MouseEvent) => {
      const dialog = e.currentTarget as Element;
      if (e.target === dialog && pressedOutside.has(dialog)) form.close();
    }}
  >
    <div class="card">
      <h2 id="form-title">${form.title}</h2>
      <div class="form">${form.fields}</div>
      <div class="actions">${form.actions}</div>
    </div>
  </dialog>`;
}

// The own look of the form, after `formStyles` and `dialogStyles`. Its fields
// are on the card with space between them. A note among them is muted, a
// refusal is red, and the buttons are a little below. The panel of an Entry on
// the scan has the same layout (scan-viewer/entry-form.ts).
export const formDialogStyles = css`
  :host {
    display: contents;
  }

  /* More space than a modal that only asks, because a form needs space. The
     padding of the card is inside the dialog, so a press on it is never a
     press on the backdrop. */
  dialog.dialog {
    max-width: min(26rem, calc(100vw - 2rem));
    margin: auto;
    padding: 0;
    color: var(--fg);
    cursor: auto;
  }

  dialog::backdrop {
    background: var(--scrim);
  }

  .card {
    padding: 1.1rem 1.25rem;
  }

  .dialog .form {
    gap: 0.6rem;
    margin-top: 0.5rem;
    border: 0;
    padding: 0;
    background: none;
  }

  .dialog label {
    grid-template-columns: 6.5rem 1fr;
    gap: 0.75rem;
  }

  .dialog input,
  .dialog select {
    padding: 0.35rem 0.5rem;
  }

  /* Space for the chevron (selectStyles). */
  .dialog select {
    padding-right: 1.6rem;
  }

  .dialog .form p {
    margin: 0.5rem 0 0.1rem;
    color: var(--muted);
  }

  .dialog .actions {
    margin-top: 1.2rem;
  }

  .dialog .form p.error {
    margin: 0;
    color: var(--danger);
  }
`;
