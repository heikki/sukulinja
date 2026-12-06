import { consume } from '@lit/context';
import { html, LitElement, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import { Asking } from '@/client/common/data/asking';
import { appState } from '@/client/common/state';
import type { AppState } from '@/client/common/state';
import { dialogStyles } from '@/client/common/ui/dialog-styles';
import { focusRingStyles } from '@/client/common/ui/focus-ring';
import { formDialog, formDialogStyles } from '@/client/common/ui/form-dialog';
import { formStyles } from '@/client/common/ui/form-styles';
import { markModal } from '@/client/common/ui/modals';
import { gedcomDate } from '@/shared/dates';
import type { FactRow, PersonDetails, PersonRow, Sex } from '@/shared/types';

import { draftStyles, PersonDraft } from './draft';
import { sexField } from './fields';

const SEXES = new Set<string>(['M', 'F', 'X', 'U']);

function shown(date: string | null) {
  return date === null ? '' : gedcomDate(date);
}

const DIED = new Set(['DEAT', 'BURI', 'CREM']);

// The Fact of the person with the tag, as the header of the panel shows it: the
// first Fact with a date, else the first Fact.
function factOf(facts: FactRow[], tag: string) {
  const own = facts.filter((f) => f.tag === tag && f.familyId === null);
  return own.find((f) => f.date !== null) ?? own[0] ?? null;
}

function bare(fact: FactRow) {
  return [fact.place, fact.address, fact.value].every(
    (v) => v === null || v === ''
  );
}

// The change of the name, sex, birth date and death of the Selected person. It
// has the same fields as the add of a person.
//
// - It starts with the name and sex of `person`, and the dates of the BIRT and
//   DEAT Facts in `details`. The details must be the details of `person`.
// - A changed date changes the date of the Fact. The place of the Fact stays.
//   Without the Fact, it adds one.
// - A cleared date removes a Fact with no place, address or value. Another
//   Fact stays, with no date.
// - A tick without a date adds a DEAT with no date ("DEAT Y"). When the person
//   has a death, burial or cremation, the tick is on and fixed. Facts removes a
//   death.
// - Save or Enter saves. Save, Cancel, Esc or a press on the scrim send
//   `closed`.
@customElement('sl-person-edit-form')
class PersonEditFormElement extends LitElement {
  static override styles = [
    focusRingStyles,
    formStyles,
    dialogStyles,
    formDialogStyles,
    draftStyles
  ];

  @consume({ context: appState }) private readonly state!: AppState;

  private readonly asking = new Asking(this);
  private readonly draft = new PersonDraft(this);

  @property({ attribute: false }) person: PersonRow | null = null;
  @property({ attribute: false }) details: PersonDetails | null = null;

  // The Facts at the start. A save changes them.
  private birth: FactRow | null = null;
  private death: FactRow | null = null;
  private deathKnown = false;

  @state() private sex: Sex = 'U';
  // The values that the app has. A save changes only the other values. After a
  // refusal, a second Save does not do the done changes again.
  private saved = { given: '', surname: '', sex: 'U', born: '', died: '' };

  constructor() {
    super();
    markModal(this);
  }

  override connectedCallback() {
    super.connectedCallback();
    const p = this.person;
    if (p === null) return;
    this.readFacts();
    this.sex = p.sex !== null && SEXES.has(p.sex) ? (p.sex as Sex) : 'U';
    this.saved = {
      ...this.saved,
      given: p.given ?? '',
      surname: p.surname ?? '',
      sex: this.sex
    };
    Object.assign(this.draft, {
      given: this.saved.given,
      surname: this.saved.surname,
      born: this.saved.born,
      died: this.saved.died,
      deathKnown: this.deathKnown
    });
  }

  private readFacts() {
    const facts = this.details?.facts ?? [];
    this.birth = factOf(facts, 'BIRT');
    this.death = factOf(facts, 'DEAT');
    this.deathKnown = facts.some((f) => DIED.has(f.tag) && f.familyId === null);
    this.saved = {
      ...this.saved,
      born: shown(this.birth?.date ?? null),
      died: shown(this.death?.date ?? null)
    };
  }

  override firstUpdated() {
    this.renderRoot.querySelector<HTMLElement>('input')?.focus();
  }

  // Not during a save, because a refusal would have no place to show.
  private close() {
    if (!this.asking.busy) this.dispatchEvent(new Event('closed'));
  }

  private async saveName(personId: number) {
    const { given, surname } = this.draft;
    const { sex, saved } = this;
    if (
      given === saved.given &&
      surname === saved.surname &&
      sex === saved.sex
    ) {
      return;
    }
    await this.state.personEdits.edit(personId, { given, surname, sex });
    this.saved = { ...saved, given, surname, sex };
  }

  // A date with no Fact gives a new Fact. A changed date keeps the other fields
  // of the Fact.
  private async saveDate(tag: string, date: string, fact: FactRow | null) {
    const { facts } = this.state;
    if (fact === null) {
      await facts.add({
        tag,
        familyId: null,
        date,
        place: '',
        address: '',
        value: '',
        type: ''
      });
      return;
    }
    if (date === '' && bare(fact)) {
      await facts.remove(fact.id);
      return;
    }
    await facts.edit(fact.id, {
      date,
      place: fact.place ?? '',
      address: fact.address ?? '',
      value: fact.value ?? '',
      type: fact.type ?? ''
    });
  }

  private async saveDates() {
    const born = this.draft.born.trim();
    const died = this.draft.died.trim();
    if (born !== this.saved.born) {
      await this.saveDate('BIRT', born, this.birth);
      this.saved = { ...this.saved, born };
    }
    if (died !== this.saved.died) {
      await this.saveDate('DEAT', died, this.death);
      this.saved = { ...this.saved, died };
      this.deathKnown ||= died !== '';
    } else if (this.draft.deceased && !this.deathKnown) {
      await this.saveDate('DEAT', '', null);
      this.deathKnown = true;
    }
  }

  private async save() {
    const p = this.person;
    if (p === null) return;
    // Only a changed date must have the typed form. A date from the file can
    // have another form.
    const { born, died } = this.draft;
    const changed = [
      ...(born.trim() === this.saved.born ? [] : [born]),
      ...(died.trim() === this.saved.died ? [] : [died])
    ];
    if (!this.draft.datesRight(changed)) return;
    const saved = await this.asking.run(async () => {
      await this.saveName(p.id);
      await this.saveDates();
    });
    if (saved) this.close();
  }

  override render() {
    return formDialog({
      title: 'Edit the person',
      close: () => {
        this.close();
      },
      save: () => {
        void this.save();
      },
      fields: html`
        ${this.draft.renderNames()}
        ${sexField(this.sex, (sex) => {
          this.sex = sex;
        })}
        ${this.draft.renderDates()}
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
            void this.save();
          }}
        >
          ${this.asking.busy ? 'Saving…' : 'Save'}
        </button>
      `
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sl-person-edit-form': PersonEditFormElement;
  }
}
