import { css, html, nothing } from 'lit';
import type { ReactiveController, ReactiveControllerHost } from 'lit';

import { TYPED_DATE_FORMS, typedDate } from '@/shared/dates';

import { deathField, nameField } from './fields';

// The styles of the fields of a PersonDraft.
export const draftStyles = css`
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
`;

// The names, the birth date and the death of a person in a form. The add form
// and the edit form use the same fields.
//
// - A tick says that the person died at an unknown date.
// - A typed death date also says it. Then the tick is on and fixed.
// - With `deathKnown`, the tree records a death already. Then the tick is also
//   on and fixed.
export class PersonDraft implements ReactiveController {
  given = '';
  surname = '';
  born = '';
  died = '';
  deceased = false;
  deathKnown = false;
  // The form shows it when a date has the wrong form.
  private dateError: string | null = null;

  constructor(private readonly host: ReactiveControllerHost) {
    host.addController(this);
  }

  hostConnected() {
    this.dateError = null;
  }

  private change(apply: () => void) {
    apply();
    this.host.requestUpdate();
  }

  get dead() {
    return this.deathKnown || this.deceased || this.died.trim() !== '';
  }

  // The result is false when one of `dates` has the wrong form. Then the form
  // shows an error.
  datesRight(dates: string[]) {
    const wrong = dates.some((d) => d.trim() !== '' && typedDate(d) === null);
    this.change(() => {
      this.dateError = wrong
        ? `Write the date like this: ${TYPED_DATE_FORMS}.`
        : null;
    });
    return !wrong;
  }

  renderNames() {
    return html`
      ${nameField('Given names', 'e.g. Matti', this.given, (v) => {
        this.change(() => {
          this.given = v;
        });
      })}
      ${nameField('Surname', 'e.g. Esimerkki', this.surname, (v) => {
        this.change(() => {
          this.surname = v;
        });
      })}
    `;
  }

  renderDates() {
    return html`
      ${nameField('Born', 'e.g. 3.3.1761', this.born, (v) => {
        this.change(() => {
          this.born = v;
          this.dateError = null;
        });
      })}
      ${deathField({
        date: this.died,
        deceased: this.dead,
        fixed: this.deathKnown,
        setDate: (v) => {
          this.change(() => {
            this.died = v;
            this.dateError = null;
          });
        },
        setDeceased: (on) => {
          this.change(() => {
            this.deceased = on;
          });
        }
      })}
      ${
        this.dateError === null
          ? nothing
          : html`<p class="error">${this.dateError}</p>`
      }
    `;
  }
}
