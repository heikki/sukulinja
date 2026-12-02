import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import { ApiError } from '@/client/dataset-api';
import { appState } from '@/client/state';
import type { AppState } from '@/client/state';
import { deleteCuts } from '@/common/tree-cut';
import type { FamilyRow, Relation } from '@/common/types';

import type { MenuItem } from '../context-menu';
import { movings } from '../person-form/moves';
import type { Moving } from '../person-form/moves';
import {
  addableRelations,
  RELATION_LABELS,
  relativeFormProps
} from '../person-form/relations';
import { unlinkings } from '../person-form/unlinkings';

import '../context-menu';
import '../person-form/delete';
import '../person-form/move';
import '../person-form/relative';
import './copy-dataset';

import type { Point } from './emit';
import { formatName } from './renderer';

// True when a delete of the person is possible. The person must not be the last
// person, and the delete must not cut the tree in two (tree-cut.ts).
function deletable(
  personId: number,
  people: { persons: Map<number, unknown>; families: readonly FamilyRow[] }
) {
  return people.persons.size > 1 && !deleteCuts(people.families, personId);
}

// The menu of a card, after a right-click: its location in the canvas and its
// person. It draws at `pos` in the chart.
export interface CardMenu {
  at: Point;
  personId: number;
  pos: Point;
}

// The menu of a right-click on the card of `box`, in its canvas, in place of
// the WebKit menu.
export function cardMenuAt(
  e: MouseEvent,
  box: { personId: number; pos: Point }
) {
  e.preventDefault();
  const canvas = (e.currentTarget as Element).closest('.canvas');
  if (canvas === null) return null;
  const rect = canvas.getBoundingClientRect();
  const at = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  return { at, personId: box.personId, pos: box.pos };
}

// The items of the menu of a card, under the name of its person:
//
// - Make Root, unless they are Root. It sends `make-root` to the chart.
// - A Reminder about them.
// - A new relative, as `addableRelations` allows. Its form opens in a modal.
// - A removal from a family, as `unlinkings` allows.
// - A move to another family, as `movings` allows.
// - A copy of all people of the chart as a new dataset, with a name first.
// - The delete of the person, with a question first.
//
// It sends `close` at the end.
@customElement('sl-card-menu')
class CardMenuElement extends SignalWatcher(LitElement) {
  static override styles = css`
    :host {
      display: contents;
    }
  `;

  @consume({ context: appState }) private readonly state!: AppState;

  @property({ attribute: false }) menu: CardMenu | null = null;
  @property({ attribute: false }) rootId: number | null = null;

  // The relation of the new person, after the pick.
  @state() private adding: Relation | null = null;
  // The move out of a family, after the pick: the form for the target.
  @state() private moving: Moving | null = null;
  // The delete, after the pick: the dialog with the question.
  @state() private deleting = false;
  // The copy of the chart as a new dataset, after the pick: the dialog for its
  // name.
  @state() private copying = false;
  // The removal from a family, after the pick. A refusal shows its reason in
  // place of the menu.
  @state() private unlinking: { refused: string | null } | null = null;

  override willUpdate(changed: Map<string, unknown>) {
    if (changed.has('menu')) {
      this.adding = null;
      this.deleting = false;
      this.copying = false;
      this.moving = null;
      this.unlinking = null;
    }
  }

  private async unlink(personId: number, familyId: number) {
    this.unlinking = { refused: null };
    try {
      await this.state.personEdits.unlink(personId, familyId);
      this.close();
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      this.unlinking = { refused: err.message };
    }
  }

  private close() {
    this.dispatchEvent(new Event('close'));
  }

  private items(menu: CardMenu, name: string): MenuItem[] {
    const people = this.state.chart.people.get();
    const root: MenuItem[] =
      menu.personId === this.rootId
        ? []
        : [
            {
              label: 'Build tree from here',
              run: () => {
                this.dispatchEvent(
                  new CustomEvent<CardMenu>('make-root', { detail: menu })
                );
              }
            }
          ];
    return [
      ...root,
      {
        label: 'Add reminder…',
        run: () => {
          // A Reminder on only the person. The Reminders list holds its form.
          this.state.reminders.draft({
            person: { personId: menu.personId, header: name },
            image: null
          });
        }
      },
      ...addableRelations(menu.personId, people).map((relation) => ({
        label: `Add ${RELATION_LABELS[relation].toLowerCase()}…`,
        run: () => {
          this.adding = relation;
        }
      })),
      ...unlinkings(menu.personId, people).map(({ familyId, label }) => ({
        label,
        run: () => {
          void this.unlink(menu.personId, familyId);
        }
      })),
      ...movings(menu.personId, people).map((moving) => ({
        label: moving.label,
        run: () => {
          this.moving = moving;
        }
      })),
      {
        label: 'New dataset from the chart…',
        run: () => {
          this.copying = true;
        }
      },
      ...(deletable(menu.personId, people)
        ? [
            {
              label: 'Delete person',
              run: () => {
                this.deleting = true;
              }
            }
          ]
        : [])
    ];
  }

  override render() {
    const { menu, adding } = this;
    const people = this.state.chart.people.get();
    const person =
      menu === null ? undefined : people.persons.get(menu.personId);
    if (menu === null || person === undefined) return nothing;
    const name = formatName(person);
    if (this.moving !== null) {
      return html`<sl-move-form
        .personId=${menu.personId}
        .moving=${this.moving}
        .heading=${`${this.moving.label.replace('…', '')}: ${name}`}
        @closed=${() => {
          this.close();
        }}
      ></sl-move-form>`;
    }
    if (this.copying) {
      return html`<sl-copy-dataset
        .personIds=${[...new Set(this.state.chart.drawn())]}
        @closed=${() => {
          this.close();
        }}
      ></sl-copy-dataset>`;
    }
    if (this.deleting) {
      return html`<sl-delete-person
        .person=${person}
        @closed=${() => {
          this.close();
        }}
      ></sl-delete-person>`;
    }
    if (this.unlinking !== null) {
      const { refused } = this.unlinking;
      if (refused === null) return nothing;
      return html`<sl-context-menu
        .items=${[{ label: 'OK', run: () => undefined }]}
        .heading=${refused}
        .at=${menu.at}
        @close=${() => {
          this.close();
        }}
      ></sl-context-menu>`;
    }
    if (adding === null) {
      return html`<sl-context-menu
        .items=${this.items(menu, name)}
        .heading=${name}
        .at=${menu.at}
        @close=${() => {
          // The menu closes before its choice runs. A picked relation opens its
          // form instead.
          queueMicrotask(() => {
            if (
              this.adding === null &&
              this.unlinking === null &&
              this.moving === null &&
              !this.deleting &&
              !this.copying
            ) {
              this.close();
            }
          });
        }}
      ></sl-context-menu>`;
    }
    const form = relativeFormProps(menu.personId, adding, people);
    return html`<sl-relative-form
      .personId=${menu.personId}
      .relation=${adding}
      .heading=${form.heading}
      .sex=${form.sex}
      .families=${form.families}
      .persons=${people.persons}
      @added=${(e: CustomEvent<{ id: number }>) => {
        void this.state.chart.added(e.detail.id);
      }}
      @closed=${() => {
        this.close();
      }}
    ></sl-relative-form>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-card-menu': CardMenuElement;
  }
}
