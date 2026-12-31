import { css } from 'lit';

// A row of Settings with a secret: its fields, its state and its button.
export const secretRowStyles = css`
  :host {
    display: grid;
    gap: 0.4rem;
    font-size: 0.85rem;
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }
  .muted {
    color: var(--muted);
  }
  .error {
    color: var(--danger);
  }
  /* These lines wrap. They do not make the Settings panel wider. */
  .error,
  .wraps {
    width: 0;
    min-width: 100%;
    white-space: normal;
  }
  input {
    flex: 1;
    min-width: 0;
    padding: 0.25rem 0.4rem;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--card);
    color: var(--fg);
    font: inherit;
  }
  button {
    padding: 0;
    background: none;
    color: var(--accent);
    border: 0;
    font: inherit;
    cursor: pointer;
  }
  button:hover:not(:disabled) {
    text-decoration: underline;
  }
  button:disabled {
    color: var(--muted);
    cursor: default;
  }
`;
