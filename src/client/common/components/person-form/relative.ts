import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import { alikePersons } from '@/client/common/components/person-search/match';
import { Asking } from '@/client/common/data/asking';
import { formatDates, formatName } from '@/client/common/data/person-labels';
import { appState } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import { dialogStyles } from '@/client/common/ui/dialog-styles';
import { focusRingStyles } from '@/client/common/ui/focus-ring';
import { formDialog, formDialogStyles } from '@/client/common/ui/form-dialog';
import { formStyles } from '@/client/common/ui/form-styles';
import { keepPointer } from '@/client/common/ui/keep-pointer';
import { markModal } from '@/client/common/ui/modals';
import { TYPED_DATE_FORMS, typedDate } from '@/shared/dates';
import type {
  NewFact,
  PersonRow,
  Relation,
  RelativeWho,
  Sex
} from '@/shared/types';

import { deathField, nameField, sexField } from './fields';
import type { ChildFamily } from './relations';

const ALIKE_MAX = 5;

function fact(tag: string, date: string): NewFact {
  return {
    tag,
    familyId: null,
    date,
    place: '',
    address: '',
    value: '',
    type: ''
  };
}

// The add of a new person as the relation of `personId`, in a modal with the
// title `heading`.
//
// - It asks for the given names, surname, sex, birth date and death date. A
//   tick says that the person died at an unknown date. For a child of a person
//   with many families, it also asks for the family.
// - The surname starts as `startSurname`. A change of family gives the surname
//   of that family, unless the surname has a change by hand.
// - People in the tree with a similar name show first. A pick of one links that
//   person instead.
// - Add or Enter adds a new person, then sends the placed person with `added`.
//   Add, Cancel, Esc or a press on the scrim send `closed`.
// - With `deferred`, it adds nobody. It sends the person to add or link with
//   `named`, so an Entry can make them (ADR-0033). It asks for no dates, because
//   the Entry gives them.
// - Presses on it stay on it, so they do not pan the content under it.
@customElement('sl-relative-form')
class RelativeFormElement extends LitElement {
  static override styles = [
    focusRingStyles,
    formStyles,
    dialogStyles,
    formDialogStyles,
    css`
      .alike {
        display: grid;
        margin: 0.1rem -0.4rem;
      }

      .dialog .alike p {
        margin: 0 0.4rem 0.1rem;
      }

      .alike button {
        padding: 0.2rem 0.4rem;
        border: 0;
        border-radius: 6px;
        background: none;
        color: var(--fg);
        font: inherit;
        text-align: left;
        cursor: pointer;
      }

      .alike button:hover:not(:disabled) {
        background: color-mix(in srgb, var(--accent) 18%, transparent);
      }

      .muted {
        color: var(--muted);
      }

      .died {
        display: grid;
        grid-template-columns: auto 1fr;
        align-items: center;
        gap: 0.4rem;
      }

      .died input[type='checkbox'] {
        margin: 0;
        padding: 0;
        accent-color: var(--accent);
      }
    `
  ];

  @consume({ context: appState }) private readonly state!: AppState;

  private readonly asking = new Asking(this);

  @property({ attribute: false }) personId = 0;
  @property({ attribute: false }) relation: Relation = 'child';
  @property({ attribute: false }) heading = '';
  @property({ attribute: false }) sex: Sex = 'U';
  @property({ attribute: false }) families: ChildFamily[] = [];
  @property({ attribute: false }) persons = new Map<number, PersonRow>();
  // Sends the person to add or link, and adds nobody.
  @property({ attribute: false }) deferred = false;
  // True when the form asks for the sex. Else the sex is `sex`.
  @property({ attribute: false }) askSex = true;
  @property({ attribute: false }) startSurname = '';

  @state() private given = '';
  @state() private surname = '';
  @state() private chosenSex: Sex | null = null;
  @state() private familyId: number | null = null;
  @state() private born = '';
  @state() private died = '';
  @state() private deceased = false;
  // The form shows it when a date has the wrong form.
  @state() private dateError: string | null = null;
  // The person and the facts that the form added already. After a refusal of a
  // fact, a second Add adds only the other facts, and no second person.
  private addedId: number | null = null;
  private readonly addedTags = new Set<string>();

  constructor() {
    super();
    markModal(this);
  }

  override connectedCallback() {
    super.connectedCallback();
    keepPointer(this);
  }

  override willUpdate(changed: Map<PropertyKey, unknown>) {
    if (changed.has('startSurname')) this.surname = this.startSurname;
  }

  override firstUpdated() {
    this.renderRoot.querySelector<HTMLElement>('input')?.focus();
  }

  // Not during a save, because a refusal would have no place to show.
  private close() {
    if (!this.asking.busy) this.dispatchEvent(new Event('closed'));
  }

  // It is empty until the name is long enough.
  private alike() {
    const others = [...this.persons.values()].filter(
      (p) => p.id !== this.personId
    );
    return alikePersons(others, `${this.given} ${this.surname}`, ALIKE_MAX);
  }

  private async save(who: RelativeWho, facts: NewFact[] = []) {
    if (this.deferred) {
      this.dispatchEvent(new CustomEvent('named', { detail: who }));
      this.close();
      return;
    }
    const familyId =
      this.families.length === 0
        ? null
        : (this.familyId ?? this.families[0]!.familyId);
    const edits = this.state.personEdits;
    const added = await this.asking.run(async () => {
      const relative = { relation: this.relation, who, familyId };
      this.addedId ??= await edits.addRelative(this.personId, relative);
      for (const fact of facts.filter((f) => !this.addedTags.has(f.tag))) {
        // eslint-disable-next-line no-await-in-loop -- the facts keep their order
        await edits.addFact(this.addedId, fact);
        this.addedTags.add(fact.tag);
      }
    });
    if (!added || this.addedId === null) return;
    this.dispatchEvent(
      new CustomEvent('added', { detail: { id: this.addedId } })
    );
    this.close();
  }

  // The BIRT and DEAT facts for the typed dates. A tick without a date gives a
  // DEAT with no date ("DEAT Y"). The result is null when a date has the wrong
  // form. Then the form shows an error.
  private facts(): NewFact[] | null {
    const born = this.born.trim();
    const died = this.died.trim();
    if ([born, died].some((d) => d !== '' && typedDate(d) === null)) {
      this.dateError = `Write the date like this: ${TYPED_DATE_FORMS}.`;
      return null;
    }
    this.dateError = null;
    return [
      ...(born === '' ? [] : [fact('BIRT', born)]),
      ...(died === '' && !this.deceased ? [] : [fact('DEAT', died)])
    ];
  }

  private saveNew() {
    const facts = this.deferred ? [] : this.facts();
    if (facts === null) return;
    void this.save(
      {
        given: this.given,
        surname: this.surname,
        sex: this.chosenSex ?? this.sex
      },
      facts
    );
  }

  // A change of family changes the surname to the surname of the father in that
  // family. A surname with a change by hand stays.
  private chooseFamily(familyId: number) {
    const chosen = this.familyId ?? this.families[0]?.familyId;
    const before = this.families.find((f) => f.familyId === chosen);
    const after = this.families.find((f) => f.familyId === familyId);
    if (before !== undefined && after !== undefined) {
      if (this.surname === before.surname) this.surname = after.surname;
    }
    this.familyId = familyId;
  }

  private renderDates() {
    if (this.deferred) return nothing;
    return html`
      ${nameField('Born', 'e.g. 3.3.1761', this.born, (v) => {
        this.born = v;
        this.dateError = null;
      })}
      ${deathField({
        date: this.died,
        deceased: this.deceased || this.died.trim() !== '',
        setDate: (v) => {
          this.died = v;
          this.dateError = null;
        },
        setDeceased: (on) => {
          this.deceased = on;
        }
      })}
      ${
        this.dateError === null
          ? nothing
          : html`<p class="error">${this.dateError}</p>`
      }
    `;
  }

  private renderFamily() {
    if (this.families.length === 0) return nothing;
    const chosen = this.familyId ?? this.families[0]!.familyId;
    return html`<label>
      <span>Family</span>
      <select
        @change=${(e: Event) => {
          this.chooseFamily(Number((e.target as HTMLSelectElement).value));
        }}
      >
        ${this.families.map(
          (f) =>
            html`<option value=${f.familyId} ?selected=${f.familyId === chosen}>
              ${f.label}
            </option>`
        )}
      </select>
    </label>`;
  }

  // Each similar person. A pick links them instead.
  private renderAlike(alike: PersonRow[]) {
    if (alike.length === 0) return nothing;
    return html`<div class="alike">
      <p>Is it one of these?</p>
      ${alike.map((p) => {
        const dates = formatDates(p);
        return html`<button
          ?disabled=${this.asking.busy}
          @click=${() => {
            void this.save({ personId: p.id });
          }}
        >
          ${formatName(p)}
          ${dates === '' ? nothing : html`<span class="muted">(${dates})</span>`}
        </button>`;
      })}
    </div>`;
  }

  private addLabel(alike: boolean) {
    if (this.asking.busy) return 'Adding…';
    return alike
      ? `${this.deferred ? 'Name' : 'Add'} as new`
      : this.deferred
        ? 'Name'
        : 'Add';
  }

  override render() {
    const alike = this.alike();
    return formDialog({
      title: this.heading,
      close: () => {
        this.close();
      },
      save: () => {
        this.saveNew();
      },
      fields: html`
        ${nameField('Given names', 'e.g. Matti', this.given, (v) => {
          this.given = v;
        })}
        ${nameField('Surname', 'e.g. Esimerkki', this.surname, (v) => {
          this.surname = v;
        })}
        ${this.renderAlike(alike)}
        ${
          this.askSex
            ? sexField(this.chosenSex ?? this.sex, (sex) => {
                this.chosenSex = sex;
              })
            : nothing
        }
        ${this.renderFamily()} ${this.renderDates()}
        ${
          this.asking.refused === null
            ? nothing
            : html`<p class="error">${this.asking.refused}</p>`
        }
      `,
      actions: html`
        <button
          ?disabled=${this.asking.busy}
          @click=${() => {
            this.close();
          }}
        >
          Cancel
        </button>
        <button
          class="primary"
          ?disabled=${this.asking.busy}
          @click=${() => {
            this.saveNew();
          }}
        >
          ${this.addLabel(alike.length > 0)}
        </button>
      `
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-relative-form': RelativeFormElement;
  }
}
