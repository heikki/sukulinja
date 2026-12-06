import { css } from 'lit';

// The styles of Facts. Each Fact is one line across the width of the panel,
// with an ellipsis for text that does not fit. It has a tint on hover, and more
// while its menu is open. Its kind is in a separate column. Under them is a
// button for a new Fact, at the right edge. Its menu is fixed in the window, so
// the scroll of the panel does not clip it.
export const personFactsStyles = css`
  .facts {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    column-gap: 0.75rem;
  }

  button.fact {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: subgrid;
    margin: 0 -1.1rem;
    padding: 0.1rem 1.1rem;
    border: 0;
    background: none;
    color: var(--fg);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  button.fact:hover {
    background: color-mix(in srgb, var(--accent) 7%, var(--card));
  }

  button.fact.menued {
    background: color-mix(in srgb, var(--accent) 14%, var(--card));
  }

  button.fact:focus-visible {
    outline-offset: -2px;
  }

  .kind,
  .text {
    white-space: nowrap;
  }

  .kind {
    color: var(--muted);
  }

  .text {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* No source supports the Fact yet. */
  .unsourced .text {
    color: var(--muted);
  }

  sl-context-menu {
    position: fixed;
  }

  /* The notes of a Fact are under its text. */
  sl-notes {
    grid-column: 2 / -1;
  }

  sl-fact-form {
    grid-column: 1 / -1;
    margin: 0.35rem 0;
  }

  button.add {
    display: block;
    margin: 0.35rem 0 0 auto;
    padding: 0;
    border: 0;
    background: none;
    color: var(--muted);
    font: inherit;
    cursor: pointer;
  }

  .facts:empty + button.add {
    margin-top: 0;
  }

  button.add:hover {
    color: var(--accent);
    text-decoration: underline;
  }
`;
