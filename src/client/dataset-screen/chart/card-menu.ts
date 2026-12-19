import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import type { MenuItem } from '@/client/common/components/context-menu';
import { movings } from '@/client/common/components/person-form/moves';
import type { Moving } from '@/client/common/components/person-form/moves';
import {
  relativeFormProps,
  relativeItems
} from '@/client/common/components/person-form/relations';
import { unlinkings } from '@/client/common/components/person-form/unlinkings';
import { ApiError } from '@/client/common/data/dataset-api';
import { formatName } from '@/client/common/data/person-labels';
import { appState } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import { currentTargetOf } from '@/client/common/ui/event-target';
import type { Point } from '@/client/common/ui/pan-zoom';
import { deleteCuts } from '@/shared/tree-cut';
import type { FamilyRow, Relation } from '@/shared/types';

import '@/client/common/components/context-menu';
import '@/client/common/components/person-form/copy-dataset';
import '@/client/common/components/person-form/delete';
import '@/client/common/components/person-form/move';
import '@/client/common/components/person-form/relative';

// True when a delete of the person is possible. The person must not be the last
// person, and the delete must not cut the tree in two (tree-cut.ts).
function deletable(
  personId: number,
  people: { persons: Map<number, unknown>; families: readonly FamilyRow[] }
) {
  return people.persons.size > 1 && !deleteCuts(people.families, personId);
}

// It draws at `pos` in the chart.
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
  const canvas = currentTargetOf(e, Element).closest('.canvas');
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

  @state() private adding: Relation | null = null;
  @state() private moving: Moving | null = null;
  @state() private deleting = false;
  @state() private copying = false;
  // A refusal shows its reason in place of the menu.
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
    const people = this.state.tree.people.get();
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
          // The Reminders list holds its form.
          this.state.reminders.draft({
            person: { personId: menu.personId, header: name },
            image: null
          });
        }
      },
      ...relativeItems(menu.personId, people, {
        verb: 'Add',
        run: (relation) => {
          this.adding = relation;
        }
      }),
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
    const people = this.state.tree.people.get();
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
      .startSurname=${form.surname}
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
