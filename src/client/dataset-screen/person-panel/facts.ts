import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import type { Ask } from '@/client/common/components/ask';
import { Asking } from '@/client/common/data/asking';
import { appState } from '@/client/common/state';
import type { AppState, Source } from '@/client/common/state';
import { focusRingStyles } from '@/client/common/ui/focus-ring';
import type { Point } from '@/client/common/ui/pan-zoom';
import { factKindLabel } from '@/shared/facts';
import type { FactRow, Marriage, NoteRow } from '@/shared/types';

import '@/client/common/components/ask';
import '@/client/common/components/context-menu';
import './fact-form';
import './note-form';
import './notes';

import { personFactsStyles } from './facts-styles';
import { factLabel, factText, sourcesOf } from './helpers';

type Editing = number | 'new' | null;

// With `deleting`, it asks before the delete.
interface FactMenu {
  fact: FactRow;
  at: Point;
  deleting: boolean;
}

// The Facts of the person and of their marriages, from birth to death.
//
// - Each row has the kind, then the date, place and other values. It is dim
//   while no source supports it.
// - A click opens its first source in the Scan viewer. When the viewer cannot
//   open it, the click sends `show-source` with the id of its Citation for
//   Sources.
// - A right-click, Shift+F10 or the menu key shows _Edit_, _Add note_ and
//   _Delete_. _Edit_ opens it in a modal. _Delete_ asks first.
// - The notes of a Fact are under it (notes.ts).
// - _Add fact_ opens the form of a new Fact. Only one form is open at a time.
// - The Entry pane sets the sources that support a Fact (ADR-0033).
@customElement('sl-person-facts')
class PersonFactsElement extends SignalWatcher(LitElement) {
  static override styles = [focusRingStyles, personFactsStyles];

  @consume({ context: appState }) private readonly state!: AppState;

  private readonly asking = new Asking(this);

  @property({ attribute: false }) facts: FactRow[] = [];
  @property({ attribute: false }) marriages: Marriage[] = [];
  @property({ attribute: false }) notes: NoteRow[] = [];

  @state() private editing: Editing = null;
  @state() private menu: FactMenu | null = null;
  // The Fact of a new note.
  @state() private noting: FactRow | null = null;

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

  private openMenu(fact: FactRow, at: Point) {
    if (this.asking.busy) return;
    this.asking.forget();
    this.menu = { fact, at, deleting: false };
  }

  private sources() {
    return this.state.selected.sources.get().flatMap((g) => g.sources);
  }

  private open(supporting: Source[]) {
    const [first] = supporting;
    if (first === undefined) return;
    if (this.state.viewer.openSource(first, { reveal: false })) return;
    this.dispatchEvent(
      new CustomEvent('show-source', {
        detail: first.citation.id,
        bubbles: true,
        composed: true
      })
    );
  }

  private async deleteFact(fact: FactRow) {
    const done = await this.asking.run(async () => {
      await this.state.facts.remove(fact.id);
    });
    if (done) this.menu = null;
  }

  private renderForm(fact: FactRow | null) {
    return html`<sl-fact-form
      .fact=${fact}
      .marriages=${this.marriages}
      .own=${this.facts.filter((f) => f.familyId === null)}
      @closed=${this.close}
    ></sl-fact-form>`;
  }

  // A Fact with no supporting source is dim. So the eye finds the Facts that
  // still need a source.
  private renderFact(f: FactRow, sources: Source[]) {
    const supporting = sourcesOf(f, sources);
    const menued = this.menu?.fact.id === f.id;
    return html`<button
        class="fact ${supporting.length === 0 ? 'unsourced' : ''} ${menued ? 'menued' : ''}"
        @click=${() => {
          this.open(supporting);
        }}
        @contextmenu=${(e: MouseEvent) => {
          e.preventDefault();
          this.openMenu(f, { x: e.clientX, y: e.clientY });
        }}
        @keydown=${(e: KeyboardEvent) => {
          // From the keyboard, Shift+F10 or the menu key opens it under the
          // start of the row.
          if (e.key !== 'ContextMenu' && !(e.key === 'F10' && e.shiftKey)) {
            return;
          }
          e.preventDefault();
          const row = (e.currentTarget as HTMLElement).getBoundingClientRect();
          this.openMenu(f, { x: row.left + 16, y: row.bottom });
        }}
      >
        <span class="kind">${factLabel(f)}</span>
        <span class="text" title=${factText(f)}>${factText(f)}</span>
      </button>
      ${this.renderNotes(f)}
      ${this.editing === f.id ? this.renderForm(f) : nothing}`;
  }

  private renderNotes(f: FactRow) {
    const notes = this.notes.filter((n) => n.factId === f.id);
    if (notes.length === 0) return nothing;
    return html`<sl-notes compact .notes=${notes}></sl-notes>`;
  }

  private renderNoteForm() {
    const fact = this.noting;
    if (fact === null) return nothing;
    return html`<sl-note-form
      .factId=${fact.id}
      factLabel=${factKindLabel(fact.tag).toLowerCase()}
      @closed=${() => {
        this.noting = null;
      }}
    ></sl-note-form>`;
  }

  private renderMenu() {
    const { menu } = this;
    if (menu === null) return nothing;
    const { fact } = menu;
    if (menu.deleting) {
      const text = factText(fact);
      const ask: Ask = {
        title: `Delete ${factKindLabel(fact.tag).toLowerCase()}?`,
        ...(text === '' ? {} : { text }),
        step: 'Delete',
        tone: 'danger'
      };
      return html`<sl-ask
        .ask=${ask}
        .busy=${this.asking.busy ? 'Deleting…' : null}
        .refused=${this.asking.refused}
        @cancel=${this.closeMenu}
        @confirm=${() => {
          void this.deleteFact(fact);
        }}
      ></sl-ask>`;
    }
    return html`<sl-context-menu
      .items=${[
        {
          label: 'Edit',
          run: () => {
            this.editing = fact.id;
          }
        },
        {
          label: 'Add note',
          run: () => {
            this.noting = fact;
          }
        },
        {
          label: 'Delete',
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

  override render() {
    const adding = this.editing === 'new';
    const sources = this.sources();
    return html`<div class="facts">
        ${this.facts.map((f) => this.renderFact(f, sources))}
      </div>
      <button
        class="add"
        @click=${() => {
          this.editing = 'new';
        }}
      >
        Add fact
      </button>
      ${adding ? this.renderForm(null) : nothing} ${this.renderNoteForm()}
      ${this.renderMenu()}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-person-facts': PersonFactsElement;
  }
}
