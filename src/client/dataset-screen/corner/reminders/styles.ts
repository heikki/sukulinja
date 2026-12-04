import { css, svg } from 'lit';

export const CHECK_ICON = svg`<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>`;

// The muted lines of the targets of a Reminder. In the list, a line with a
// target is a link (button.go). The modal of its text has the lines too.
export const reminderLineStyles = css`
  .lines {
    display: flex;
    flex-direction: column;
    min-width: 0;
    color: var(--muted);
    font-size: 0.85rem;
  }

  .lines > * {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  button.go {
    padding: 0;
    border: 0;
    background: none;
    color: var(--muted);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  button.go:hover {
    color: var(--accent);
    text-decoration: underline;
  }

  .chip {
    margin-left: 0.4rem;
    padding: 0.05rem 0.45rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--fg) 8%, transparent);
  }
`;

// The lines and the text under them are on the left. Done and Delete are at the end, at
// the top. The text is a button without a frame, and its colour changes on
// hover.
const row = css`
  :host {
    display: block;
  }

  .row {
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
  }

  .body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.1rem;
    min-width: 0;
  }

  .acts {
    display: flex;
    flex: none;
    gap: 0.25rem;
  }

  button.text {
    padding: 0;
    border: 0;
    background: none;
    color: var(--fg);
    font: inherit;
    font-size: 0.9rem;
    text-align: left;
    overflow-wrap: anywhere;
    cursor: pointer;
  }

  /* The text keeps its newlines. The span has no space around the text. */
  button.text span {
    white-space: pre-line;
  }

  button.text:hover {
    color: var(--accent);
  }

  p.error {
    margin: 0.25rem 0 0;
    color: var(--danger);
    font-size: 0.85rem;
  }
`;

export const reminderStyles = [reminderLineStyles, row];
