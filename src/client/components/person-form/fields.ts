import { html } from 'lit';

import type { Sex } from '@/common/types';

// The sex of a person, as the forms name it.
const SEXES: Array<[Sex, string]> = [
  ['M', 'Male'],
  ['F', 'Female'],
  ['U', 'Unknown']
];
// The GEDCOM X. Only a person with X gets it as a choice, so a form does not
// lose it without a request.
const OTHER: [Sex, string] = ['X', 'Other'];

// The field of a name, with a label. It gives the typed text to `set`.
export function nameField(
  label: string,
  hint: string,
  value: string,
  set: (value: string) => void
) {
  return html`<label>
    <span>${label}</span>
    <input
      type="text"
      autocomplete="off"
      placeholder=${hint}
      .value=${value}
      @input=${(e: Event) => {
        set((e.target as HTMLInputElement).value);
      }}
    />
  </label>`;
}

// The picked sex. It gives a new pick to `set`.
export function sexField(sex: Sex, set: (sex: Sex) => void) {
  return html`<label>
    <span>Sex</span>
    <select
      @change=${(e: Event) => {
        set((e.target as HTMLSelectElement).value as Sex);
      }}
    >
      ${(sex === 'X' ? [...SEXES, OTHER] : SEXES).map(
        ([value, label]) =>
          html`<option value=${value} ?selected=${value === sex}>
            ${label}
          </option>`
      )}
    </select>
  </label>`;
}
