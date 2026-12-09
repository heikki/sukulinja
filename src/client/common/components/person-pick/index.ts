import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { css, html, LitElement } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import {
  relativeFormProps,
  relativeItems
} from '@/client/common/components/person-form/relations';
import { appState } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import type { Point } from '@/client/common/ui/pan-zoom';
import type {
  PersonName,
  PersonRow,
  Relation,
  RelativeWho,
  Sex
} from '@/shared/types';

import type { PersonChoice } from './choices';

import '@/client/common/components/context-menu';
import '@/client/common/components/person-form/relative';
import '@/client/common/components/person-search';

function stop(e: Event) {
  e.stopPropagation();
}

// The search keeps this much room below its top for its input and the full
// list of results (person-search/index.ts).
const SEARCH_HEIGHT_PX = 32 + 2 + 320;
const EDGE_PX = 4;

// The pick of a person at the menu of a viewer, for the new item there.
//
// - A menu of `choices` under `heading` comes first.
// - Then "New father…" and the other relations of `relativesOf`. They open the
//   new-relative form, a modal, and pick the person that it puts in the tree.
// - Then "Someone else…" opens the search of `persons` in its place.
// - It sends the picked person with `pick`, and sends `close` on Esc or a press
//   at another place.
// - With `newOne`, its "New …" makes nobody. It sends the typed name with
//   `pick-new`, so an Entry can make the person (ADR-0033).
// - The search stays inside its positioned parent, with room for its results.
//   So a sidebar next to the viewer does not hide it.
// - Presses on it stay on it, so they do not pan the picture under it.
@customElement('sl-person-pick')
class PersonPickElement extends SignalWatcher(LitElement) {
  static override styles = css`
    :host {
      display: contents;
    }

    sl-context-menu,
    sl-relative-form,
    .search {
      pointer-events: auto;
    }

    .search {
      position: absolute;
      z-index: 2;
      width: 16rem;
    }
  `;

  @property({ attribute: false }) heading = '';
  @property({ attribute: false }) at: Point = { x: 0, y: 0 };
  @property({ attribute: false }) choices: PersonChoice[] = [];
  @property({ attribute: false }) persons = new Map<number, PersonRow>();
  @property({ attribute: false }) relativesOf: number | null = null;
  // Null allows any.
  @property({ attribute: false }) newAs: Relation | null = null;
  @property({ attribute: false }) newOne: {
    label: string;
    sex: Sex | null;
  } | null = null;
  @property({ attribute: false }) search = true;

  @consume({ context: appState }) private readonly state!: AppState;

  @state() private searching = false;
  @state() private adding: Relation | null = null;
  @state() private namingNew = false;

  override connectedCallback() {
    super.connectedCallback();
    window.addEventListener('mousedown', this.onOutside, true);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('mousedown', this.onOutside, true);
  }

  // The search gets the typing when it opens, after the draw of its input.
  override updated(changed: Map<string, unknown>) {
    if (this.searching) this.keepSearchInside();
    if (!changed.has('searching') || !this.searching) return;
    const search = this.renderRoot.querySelector('sl-person-search');
    void search?.updateComplete.then(() => {
      search.focusInput();
    });
  }

  // It moves the search in from the right and bottom edges of its positioned
  // parent. The results hang below the input, so the room below includes them.
  private keepSearchInside() {
    const search = this.renderRoot.querySelector<HTMLElement>('.search');
    const parent = search?.offsetParent ?? null;
    if (search === null || parent === null) return;
    const maxX = parent.clientWidth - search.offsetWidth - EDGE_PX;
    const maxY = parent.clientHeight - SEARCH_HEIGHT_PX - EDGE_PX;
    const x = Math.max(EDGE_PX, Math.min(this.at.x, maxX));
    const y = Math.max(EDGE_PX, Math.min(this.at.y, maxY));
    search.style.left = `${x}px`;
    search.style.top = `${y}px`;
  }

  private close() {
    this.dispatchEvent(new CustomEvent('close'));
  }

  private picked(id: number) {
    this.dispatchEvent(new CustomEvent('pick', { detail: { id } }));
  }

  // A press outside the search closes it, as for a menu. The search sees the
  // press before other elements can stop it. Presses on the search stop there.
  private readonly onOutside = (e: MouseEvent) => {
    if (!this.searching) return;
    const search = this.renderRoot.querySelector('.search');
    if (search !== null && e.composedPath().includes(search)) return;
    this.close();
  };

  // Esc clears the typed text, as the search does, then closes it. The Esc
  // handler of the viewer never gets it.
  private renderSearch() {
    return html`<div
      class="search"
      @mousedown=${stop}
      @wheel=${stop}
      @dblclick=${stop}
      @contextmenu=${stop}
      @keydown=${(e: KeyboardEvent) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        if (!e.defaultPrevented) this.close();
        e.preventDefault();
      }}
    >
      <sl-person-search
        .persons=${this.persons}
        @pick=${(e: CustomEvent<{ id: number }>) => {
          this.picked(e.detail.id);
        }}
      ></sl-person-search>
    </div>`;
  }

  private renderNew(personId: number, relation: Relation) {
    const people = this.state.tree.people.get();
    const form = relativeFormProps(personId, relation, people);
    return html`<sl-relative-form
      .personId=${personId}
      .relation=${relation}
      .heading=${form.heading}
      .sex=${form.sex}
      .startSurname=${form.surname}
      .families=${form.families}
      .persons=${people.persons}
      @added=${(e: CustomEvent<{ id: number }>) => {
        this.picked(e.detail.id);
      }}
      @closed=${() => {
        this.close();
      }}
    ></sl-relative-form>`;
  }

  private renderNewOne(newOne: { label: string; sex: Sex | null }) {
    return html`<sl-relative-form
      .heading=${`New ${newOne.label}`}
      .sex=${newOne.sex ?? 'M'}
      .askSex=${newOne.sex === null}
      .deferred=${true}
      .persons=${this.state.tree.people.get().persons}
      @named=${(e: CustomEvent<RelativeWho>) => {
        const who = e.detail;
        if ('personId' in who) this.picked(who.personId);
        else this.pickedNew(who);
      }}
      @closed=${() => {
        this.close();
      }}
    ></sl-relative-form>`;
  }

  private pickedNew(name: PersonName) {
    this.dispatchEvent(new CustomEvent('pick-new', { detail: name }));
  }

  // With `newOne`, only that relation.
  private newItems() {
    if (this.newOne !== null) {
      return [
        {
          label: `New ${this.newOne.label}…`,
          run: () => {
            this.namingNew = true;
          }
        }
      ];
    }
    const of = this.relativesOf;
    if (of === null) return [];
    const people = this.state.tree.people.get();
    return relativeItems(of, people, {
      verb: 'New',
      only: this.newAs,
      run: (relation) => {
        this.adding = relation;
      }
    });
  }

  override render() {
    if (this.searching) return this.renderSearch();
    if (this.namingNew && this.newOne !== null) {
      return this.renderNewOne(this.newOne);
    }
    if (this.adding !== null && this.relativesOf !== null) {
      return this.renderNew(this.relativesOf, this.adding);
    }
    const items = [
      ...this.choices.map((c) => ({
        label: c.label,
        muted: c.muted,
        run: () => {
          this.picked(c.personId);
        }
      })),
      ...this.newItems(),
      ...(this.search
        ? [
            {
              label: 'Someone else…',
              run: () => {
                this.searching = true;
              }
            }
          ]
        : [])
    ];
    return html`<sl-context-menu
      .items=${items}
      .heading=${this.heading}
      .at=${this.at}
      @close=${() => {
        // The menu asks to close before it runs the chosen item. The item can
        // open the search instead.
        queueMicrotask(() => {
          if (!this.searching && this.adding === null && !this.namingNew) {
            this.close();
          }
        });
      }}
    ></sl-context-menu>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-person-pick': PersonPickElement;
  }
}
