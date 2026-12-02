// The rows of Settings: a muted label, then a small choice as buttons side by
// side. The chosen button is raised. A hint can go under a choice.

import { css, html } from 'lit';

export const rowStyles = css`
  .label {
    font-size: 0.85rem;
    color: var(--muted);
  }
  /* A note under the choice of a row, such as the cost of the model. */
  .hint {
    margin-top: -0.5rem;
    font-size: 0.75rem;
    color: var(--muted);
  }
  /* Equal segments, each with the width of the longest label of the row.
   The rows stretch to the widest row, so they align as one column. */
  .segmented {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    gap: 2px;
    padding: 2px;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 7px;
  }
  .segmented button {
    min-width: 2rem;
    padding: 0.3rem 0.65rem;
    background: none;
    color: var(--muted);
    border: 0;
    border-radius: 5px;
    font: inherit;
    font-size: 0.85rem;
    cursor: pointer;
  }
  .segmented button:hover {
    color: var(--accent);
  }
  /* Colour and the raised fill mark it, not weight. A bolder label would
   make its column wider, and so every segment and the popover. */
  .segmented button[aria-pressed='true'] {
    background: var(--card);
    color: var(--fg);
    box-shadow: 0 0 0 1px var(--border);
  }
`;

export interface Choice<T> {
  value: T;
  label: string;
}

// The choices with `current` raised, as a group with the `name` of its row. A
// pick calls `pick` with the choice.
export function segmented<T>(
  name: string,
  choices: ReadonlyArray<Choice<T>>,
  current: T,
  pick: (value: T) => void
) {
  return html`<div class="segmented" role="group" aria-label=${name}>
    ${choices.map(
      ({ value, label }) => html`
        <button
          aria-pressed=${value === current}
          @click=${() => {
            pick(value);
          }}
        >
          ${label}
        </button>
      `
    )}
  </div>`;
}

export const OFF_ON: ReadonlyArray<Choice<boolean>> = [
  { value: false, label: 'Off' },
  { value: true, label: 'On' }
];
