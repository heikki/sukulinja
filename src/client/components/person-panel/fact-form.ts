import { SignalWatcher } from '@lit-labs/signals';
import { consume } from '@lit/context';
import { css, html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import { Asking } from '@/client/asking';
import { dialogStyles } from '@/client/dialog-styles';
import { focusRingStyles } from '@/client/focus-ring';
import { formDialog, formDialogStyles } from '@/client/form-dialog';
import { formStyles } from '@/client/form-styles';
import { markModal } from '@/client/modals';
import { appState } from '@/client/state';
import type { AppState } from '@/client/state';
import { gedcomDate } from '@/common/dates';
import {
  ADDABLE_FACTS,
  addableTo,
  factKindLabel,
  hasType,
  hasValue
} from '@/common/facts';
import type { FactFields, FactRow, Marriage } from '@/common/types';

import '../line-field';

// The values of a Fact, as the form shows them.
function fieldsOf(fact: FactRow): FactFields {
  return {
    date: fact.date === null ? '' : gedcomDate(fact.date),
    place: fact.place ?? '',
    address: fact.address ?? '',
    value: fact.value === 'Y' ? '' : (fact.value ?? ''),
    type: fact.type ?? ''
  };
}

const BLANK: FactFields = {
  date: '',
  place: '',
  address: '',
  value: '',
  type: ''
};

// A spouse, as the marriage form names them.
function spouseLabel(m: Marriage) {
  return m.spouse === null ? 'with an unknown spouse' : `with ${m.spouse}`;
}

// The add or change of a Fact, in a modal. The form has these fields:
//
// - The kind, which a new Fact picks. A marriage also picks the spouse when
//   there are many.
// - The date and the place.
// - The address, for a residence or for a Fact with a recorded address.
// - The value of an attribute, and the type of an Event.
//
// Save or Enter saves it. Save, Cancel, Esc or a press on the scrim send
// `closed`. The menu of Facts has the delete.
@customElement('sl-fact-form')
class FactFormElement extends SignalWatcher(LitElement) {
  static override styles = [
    focusRingStyles,
    formStyles,
    dialogStyles,
    formDialogStyles,
    css`
      /* A place can have a few lines. Its label stays at the first line. */
      label.lines {
        align-items: start;
      }

      label.lines span {
        padding-top: 0.3rem;
      }
    `
  ];

  @consume({ context: appState }) private readonly state!: AppState;

  private readonly asking = new Asking(this);

  // The changed Fact, or null for a new Fact.
  @property({ attribute: false }) fact: FactRow | null = null;
  // The possible families for the Facts of a new marriage.
  @property({ attribute: false }) marriages: Marriage[] = [];
  // The Facts of the person, so a new Fact is not a second birth.
  @property({ attribute: false }) own: FactRow[] = [];

  @state() private tag = ADDABLE_FACTS[0]!.tag;
  @state() private familyId: number | null = null;
  @state() private fields: FactFields = BLANK;

  constructor() {
    super();
    markModal(this);
  }

  override connectedCallback() {
    super.connectedCallback();
    if (this.fact !== null) this.fields = fieldsOf(this.fact);
    this.state.facts.loadPlaces();
  }

  // The kind of a new Fact must be in the list. When the Facts of the person
  // change and they now have that kind, the form uses the first kind.
  override willUpdate() {
    if (this.fact !== null) return;
    const kinds = this.kinds();
    if (!kinds.some((k) => k.tag === this.tag)) {
      this.tag = kinds[0]?.tag ?? this.tag;
    }
  }

  override firstUpdated() {
    this.renderRoot
      .querySelector<HTMLElement>('select, input, sl-line-field')
      ?.focus();
  }

  // The possible kinds of a new Fact. A kind that the person can have only once
  // is not in the list when they have it. A marriage kind needs a family for
  // it.
  private kinds() {
    return addableTo(this.own).filter(
      (k) => !k.family || this.marriages.length > 0
    );
  }

  private get kind() {
    return this.fact?.tag ?? this.tag;
  }

  // Not during a save, because a refusal would have no place to show.
  private close() {
    if (!this.asking.busy) this.dispatchEvent(new Event('closed'));
  }

  private async run(save: () => Promise<void>) {
    if (await this.asking.run(save)) this.close();
  }

  private save() {
    const { facts } = this.state;
    const { fact, fields } = this;
    void this.run(async () => {
      if (fact !== null) {
        await facts.edit(fact.id, fields);
        return;
      }
      const family = ADDABLE_FACTS.find((k) => k.tag === this.tag)?.family;
      const familyId =
        family === true
          ? (this.familyId ?? this.marriages[0]?.familyId ?? null)
          : null;
      await facts.add({ ...fields, tag: this.tag, familyId });
    });
  }

  // Enter saves and Esc closes, from any field. The other keys go to the field.
  private readonly onKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      this.close();
    } else if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      this.save();
    }
  };

  private set(key: keyof FactFields) {
    return (e: Event) => {
      const { value } = e.target as HTMLInputElement | HTMLTextAreaElement;
      this.fields = { ...this.fields, [key]: value };
    };
  }

  private renderKind() {
    if (this.fact !== null) return nothing;
    const kinds = this.kinds();
    return html`<label>
      <span>Kind</span>
      <select
        @change=${(e: Event) => {
          this.tag = (e.target as HTMLSelectElement).value;
        }}
      >
        ${kinds.map(
          (k) =>
            html`<option value=${k.tag} ?selected=${k.tag === this.tag}>
              ${factKindLabel(k.tag)}
            </option>`
        )}
      </select>
    </label>`;
  }

  private renderSpouse() {
    if (this.fact !== null || this.marriages.length < 2) return nothing;
    const family = ADDABLE_FACTS.find((k) => k.tag === this.tag)?.family;
    if (family !== true) return nothing;
    const chosen = this.familyId ?? this.marriages[0]!.familyId;
    return html`<label>
      <span>Spouse</span>
      <select
        @change=${(e: Event) => {
          this.familyId = Number((e.target as HTMLSelectElement).value);
        }}
      >
        ${this.marriages.map(
          (m) =>
            html`<option value=${m.familyId} ?selected=${m.familyId === chosen}>
              ${spouseLabel(m)}
            </option>`
        )}
      </select>
    </label>`;
  }

  private renderField(
    key: keyof FactFields,
    label: string,
    placeholder: string
  ) {
    return html`<label>
      <span>${label}</span>
      <input
        type="text"
        autocomplete="off"
        placeholder=${placeholder}
        .value=${this.fields[key]}
        @input=${this.set(key)}
      />
    </label>`;
  }

  // A field that wraps and grows, as a place does, with `suggestions`.
  private renderLines(
    key: keyof FactFields,
    label: string,
    placeholder: string,
    suggestions: readonly string[] = []
  ) {
    return html`<label class="lines">
      <span>${label}</span>
      <sl-line-field
        label=${label}
        placeholder=${placeholder}
        .value=${this.fields[key]}
        .suggestions=${suggestions}
        @input=${this.set(key)}
      ></sl-line-field>
    </label>`;
  }

  private renderButtons() {
    const { busy } = this.asking;
    return html`<button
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
          this.save();
        }}
      >
        ${busy ? 'Saving…' : 'Save'}
      </button>`;
  }

  override render() {
    const tag = this.kind;
    const places = this.state.facts.places.get();
    const kind = factKindLabel(tag).toLowerCase();
    return formDialog({
      title: this.fact === null ? 'Add fact' : `Edit ${kind}`,
      close: () => {
        this.close();
      },
      keydown: this.onKeyDown,
      fields: html`
        ${this.renderKind()} ${this.renderSpouse()}
        ${
          hasType(tag)
            ? this.renderField('type', 'Type', 'e.g. Muutto')
            : nothing
        }
        ${
          hasValue(tag)
            ? this.renderField('value', factKindLabel(tag), 'e.g. torppari')
            : nothing
        }
        ${this.renderField('date', 'Date', 'e.g. 3.3.1761 or n. 1761')}
        ${this.renderLines('place', 'Place', 'e.g. Tuppurala, Juva', places)}
        ${
          tag === 'RESI' || (this.fact?.address ?? null) !== null
            ? this.renderLines('address', 'Address', 'e.g. Kauppakatu 1')
            : nothing
        }
        ${
          this.asking.refused === null
            ? nothing
            : html`<p class="error">${this.asking.refused}</p>`
        }
      `,
      actions: this.renderButtons()
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-fact-form': FactFormElement;
  }
}
