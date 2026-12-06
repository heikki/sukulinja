import { html } from 'lit';

import type { Sex } from '@/shared/types';

const SEXES: Array<[Sex, string]> = [
  ['M', 'Male'],
  ['F', 'Female'],
  ['U', 'Unknown']
];
// The GEDCOM X. Only a person with X gets it as a choice, so a form does not
// lose it without a request.
const OTHER: [Sex, string] = ['X', 'Other'];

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

// The tick says that the person died. A typed date also says it, so the tick
// is then on and fixed. With `fixed`, the tick is on and fixed for another
// reason.
export function deathField(died: {
  date: string;
  deceased: boolean;
  fixed?: boolean;
  setDate: (value: string) => void;
  setDeceased: (on: boolean) => void;
}) {
  const dated = died.date.trim() !== '';
  return html`<label>
    <span>Died</span>
    <span class="died">
      <input
        type="checkbox"
        aria-label="Deceased"
        title="Deceased"
        .checked=${died.deceased}
        ?disabled=${dated || died.fixed === true}
        @change=${(e: Event) => {
          died.setDeceased((e.target as HTMLInputElement).checked);
        }}
      />
      <input
        type="text"
        autocomplete="off"
        aria-label="Death date"
        placeholder="date, if known"
        .value=${died.date}
        @input=${(e: Event) => {
          died.setDate((e.target as HTMLInputElement).value);
        }}
      />
    </span>
  </label>`;
}
