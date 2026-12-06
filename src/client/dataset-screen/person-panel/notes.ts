import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import type { Ask } from '@/client/common/components/ask';
import { Asking } from '@/client/common/data/asking';
import { appState } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import { focusRingStyles } from '@/client/common/ui/focus-ring';
import type { Point } from '@/client/common/ui/pan-zoom';
import { noteLines, noteWords } from '@/shared/notes';
import type { NotePart } from '@/shared/notes';
import type { NoteRow } from '@/shared/types';

import '@/client/common/components/ask';
import '@/client/common/components/context-menu';
import './note-form';

// With `deleting`, it asks before the delete.
interface NoteMenu {
  note: NoteRow;
  at: Point;
  deleting: boolean;
}

// A link opens in the web browser (server/index.ts).
function renderPart(p: NotePart) {
  const text = p.bold ? html`<strong>${p.text}</strong>` : p.text;
  return p.href === null
    ? text
    : html`<a href=${p.href} target="_blank" rel="noopener">${text}</a>`;
}

function renderNote(text: string) {
  return noteLines(text).map(
    (l) =>
      html`<p class="line ${l.item ? 'item' : ''}">
        ${l.parts.map(renderPart)}
      </p>`
  );
}

// The notes of the person, or of one of their Facts (`compact`).
//
// - A note shows its lines. Bold text and links stay. A web address in the
//   text is a link too.
// - A right-click, Shift+F10 or the menu key shows _Edit_ and _Delete_. _Edit_
//   opens it in a modal. _Delete_ asks first.
// - With `adding`, _Add note_ under them opens the form of a new note of the
//   person.
@customElement('sl-notes')
class NotesElement extends SignalWatcher(LitElement) {
  static override styles = [
    focusRingStyles,
    css`
      :host {
        display: block;
      }

      .note {
        margin: 0 -1.1rem;
        padding: 0.15rem 1.1rem;
        overflow-wrap: anywhere;
      }

      .note + .note {
        margin-top: 0.35rem;
      }

      :host(:not([compact])) .note:hover {
        background: color-mix(in srgb, var(--accent) 7%, var(--card));
      }

      .note.menued {
        background: color-mix(in srgb, var(--accent) 14%, var(--card));
      }

      .note:focus-visible {
        outline-offset: -2px;
      }

      /* A note of a Fact is under its text, smaller and dim. */
      :host([compact]) .note {
        margin: 0;
        padding: 0 0 0.15rem;
        color: var(--muted);
        font-size: 0.85em;
      }

      :host([compact]) .note + .note {
        margin-top: 0;
      }

      .line {
        margin: 0;
        min-height: 1lh;
      }

      .line.item {
        padding-left: 1em;
        text-indent: -0.7em;
      }

      .line.item::before {
        content: '•';
        display: inline-block;
        width: 0.7em;
        text-indent: 0;
      }

      a {
        color: var(--accent);
      }

      sl-context-menu {
        position: fixed;
      }

      button.add {
        display: block;
        margin: 0.35rem 0 0 auto;
        padding: 0;
        border: 0;
        background: none;
        color: var(--muted);
        font: inherit;
        cursor: pointer;
      }

      .notes:empty + button.add {
        margin-top: 0;
      }

      button.add:hover {
        color: var(--accent);
        text-decoration: underline;
      }
    `
  ];

  @consume({ context: appState }) private readonly state!: AppState;

  private readonly asking = new Asking(this);

  @property({ attribute: false }) notes: NoteRow[] = [];
  @property({ type: Boolean }) adding = false;
  @property({ type: Boolean, reflect: true }) compact = false;

  @state() private editing: NoteRow | 'new' | null = null;
  @state() private menu: NoteMenu | null = null;

  private readonly close = () => {
    this.editing = null;
  };

  private readonly closeMenu = () => {
    if (this.asking.busy) return;
    this.asking.forget();
    this.menu = null;
  };

  // The menu stays at its open location, so a scroll of the rows under it
  // closes it. Its question stays.
  private readonly onScroll = () => {
    if (this.menu !== null && !this.menu.deleting) this.closeMenu();
  };

  override connectedCallback() {
    super.connectedCallback();
    window.addEventListener('scroll', this.onScroll, true);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('scroll', this.onScroll, true);
  }

  private openMenu(note: NoteRow, at: Point) {
    if (this.asking.busy) return;
    this.asking.forget();
    this.menu = { note, at, deleting: false };
  }

  private async deleteNote(note: NoteRow) {
    const done = await this.asking.run(async () => {
      await this.state.notes.remove(note.id);
    });
    if (done) this.menu = null;
  }

  private renderOne(n: NoteRow) {
    const menued = this.menu?.note.id === n.id;
    return html`<div
      class="note ${menued ? 'menued' : ''}"
      tabindex="0"
      @contextmenu=${(e: MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        this.openMenu(n, { x: e.clientX, y: e.clientY });
      }}
      @keydown=${(e: KeyboardEvent) => {
        // From the keyboard, Shift+F10 or the menu key opens it under the
        // start of the note.
        if (e.key !== 'ContextMenu' && !(e.key === 'F10' && e.shiftKey)) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
        this.openMenu(n, { x: box.left + 16, y: box.bottom });
      }}
    >
      ${renderNote(n.text)}
    </div>`;
  }

  private renderMenu() {
    const { menu } = this;
    if (menu === null) return nothing;
    const { note } = menu;
    if (menu.deleting) {
      const ask: Ask = {
        title: 'Delete note?',
        text: noteWords(note.text),
        step: 'Delete',
        tone: 'danger'
      };
      return html`<sl-ask
        .ask=${ask}
        .busy=${this.asking.busy ? 'Deleting…' : null}
        .refused=${this.asking.refused}
        @cancel=${this.closeMenu}
        @confirm=${() => {
          void this.deleteNote(note);
        }}
      ></sl-ask>`;
    }
    return html`<sl-context-menu
      .items=${[
        {
          label: 'Edit note',
          run: () => {
            this.editing = note;
          }
        },
        {
          label: 'Delete note',
          run: () => {
            this.menu = { ...menu, deleting: true };
          }
        }
      ]}
      .at=${menu.at}
      @close=${() => {
        // The menu asks to close before its choice runs. Delete then asks its
        // question.
        queueMicrotask(() => {
          if (this.menu === menu) this.menu = null;
        });
      }}
    ></sl-context-menu>`;
  }

  private renderForm() {
    const { editing } = this;
    if (editing === null) return nothing;
    return html`<sl-note-form
      .note=${editing === 'new' ? null : editing}
      @closed=${this.close}
    ></sl-note-form>`;
  }

  override render() {
    return html`<div class="notes">
        ${this.notes.map((n) => this.renderOne(n))}
      </div>
      ${
        this.adding
          ? html`<button
              class="add"
              @click=${() => {
                this.editing = 'new';
              }}
            >
              Add note
            </button>`
          : nothing
      }
      ${this.renderForm()} ${this.renderMenu()}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-notes': NotesElement;
  }
}
