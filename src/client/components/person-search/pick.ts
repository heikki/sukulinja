import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { css, html, LitElement } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import type { Point } from '@/client/pan-zoom';
import { appState } from '@/client/state';
import type { AppState } from '@/client/state';
import type {
  PersonName,
  PersonRow,
  Relation,
  RelativeWho,
  Sex
} from '@/common/types';

import {
  addableRelations,
  RELATION_LABELS,
  relativeFormProps
} from '../person-form/relations';
import type { PersonChoice } from './choices';

import '../context-menu';
import '../person-form/relative';
import './index';

function stop(e: Event) {
  e.stopPropagation();
}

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
  // The person for a new relative: the Selected person.
  @property({ attribute: false }) relativesOf: number | null = null;
  // The only possible relation of a new relative. Null allows any.
  @property({ attribute: false }) newAs: Relation | null = null;
  // A new person with a name, but not made: their relation ("father"), and
  // their sex, or null to ask for it.
  @property({ attribute: false }) newOne: {
    label: string;
    sex: Sex | null;
  } | null = null;
  // True when a search for another person is possible.
  @property({ attribute: false }) search = true;

  @consume({ context: appState }) private readonly state!: AppState;

  @state() private searching = false;
  // The relation of the new person, after the pick.
  @state() private adding: Relation | null = null;
  // True while the form names a new person, for `newOne`.
  @state() private namingNew = false;

  override connectedCallback() {
    super.connectedCallback();
    window.addEventListener('mousedown', this.onOutside);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('mousedown', this.onOutside);
  }

  // The search gets the typing when it opens, after the draw of its input.
  override updated(changed: Map<string, unknown>) {
    if (!changed.has('searching') || !this.searching) return;
    const search = this.renderRoot.querySelector('sl-person-search');
    void search?.updateComplete.then(() => {
      search.focusInput();
    });
  }

  private close() {
    this.dispatchEvent(new CustomEvent('close'));
  }

  private picked(id: number) {
    this.dispatchEvent(new CustomEvent('pick', { detail: { id } }));
  }

  // A press outside the search closes it, as for a menu. Presses on it stop
  // there.
  private readonly onOutside = () => {
    if (this.searching) this.close();
  };

  // Esc clears the typed text, as the search does, then closes it. The Esc
  // handler of the viewer never gets it.
  private renderSearch() {
    return html`<div
      class="search"
      style="left: ${this.at.x}px; top: ${this.at.y}px"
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

  // The form of the new relative of `relativesOf`, as `relation`.
  private renderNew(personId: number, relation: Relation) {
    const people = this.state.chart.people.get();
    const form = relativeFormProps(personId, relation, people);
    return html`<sl-relative-form
      .personId=${personId}
      .relation=${relation}
      .heading=${form.heading}
      .sex=${form.sex}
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

  // The form for a new person with a name, but not made.
  private renderNewOne(newOne: { label: string; sex: Sex | null }) {
    return html`<sl-relative-form
      .heading=${`New ${newOne.label}`}
      .sex=${newOne.sex ?? 'M'}
      .askSex=${newOne.sex === null}
      .deferred=${true}
      .persons=${this.state.chart.people.get().persons}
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

  // "New father…" and the other relations of `relativesOf`. With `newOne`, only
  // that relation.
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
    const people = this.state.chart.people.get();
    const relations = addableRelations(of, people).filter(
      (r) => this.newAs === null || r === this.newAs
    );
    return relations.map((relation) => ({
      label: `New ${RELATION_LABELS[relation].toLowerCase()}…`,
      run: () => {
        this.adding = relation;
      }
    }));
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
