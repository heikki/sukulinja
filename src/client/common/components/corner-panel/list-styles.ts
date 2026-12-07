import { css } from 'lit';

import { focusRingStyles } from '@/client/common/ui/focus-ring';

// A list that scrolls puts its scrollbar in the right margin of the panel. The
// panel has a padding of 1rem (popoverStyles). So the scrollbar is not on the
// buttons at the end of the rows. The rows keep the width of the bar above.
// Put it after the margin and the padding of the list.
export const scrollbarInMargin = css`
  margin-right: -1rem;
  padding-right: 1rem;
  /* An exact clip at its edge. Else WebKit shows one pixel of the rows above
     it at some scroll positions. */
  clip-path: inset(0);
`;

// - Rows scroll between the tabs of the panel and the actions of the list. Each
//   row is a button with its text and its target.
// - A note shows when the list is empty.
// - A toggle like a link is under the list.
// - Each tab ends with the same foot.
const list = css`
  :host {
    display: flex;
    flex: 1;
    min-height: 0;
    flex-direction: column;
  }

  ul {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    margin: 0 -0.75rem 1rem;
    padding: 0;
    list-style: none;
  }

  button {
    font: inherit;
    cursor: pointer;
  }

  button.row {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    width: 100%;
    padding: 0.45rem 0.75rem;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--fg);
    font-size: 0.9rem;
    text-align: left;
  }

  button.row:hover {
    background: color-mix(in srgb, var(--fg) 8%, transparent);
  }

  button.row:disabled {
    cursor: default;
  }

  button.row:disabled:hover {
    background: none;
  }

  button.row.done {
    opacity: 0.55;
  }

  .text {
    white-space: pre-line;
    overflow-wrap: anywhere;
  }

  .on {
    color: var(--muted);
    font-size: 0.85em;
  }

  .chip {
    margin-left: 0.4rem;
    padding: 0.05rem 0.45rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--fg) 8%, transparent);
    font-size: 0.9em;
  }

  p.muted {
    margin: 0 0 1rem;
    color: var(--muted);
  }

  .actions {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  /* At the bottom of the tab, under the scroll area, after a line. It is
     always one line high, so the foot of every tab is at the same place. */
  .foot {
    margin-top: auto;
    display: flex;
    align-items: center;
    gap: 1rem;
    padding-top: 0.75rem;
    border-top: 1px solid var(--border);
    line-height: 1rem;
  }

  button.toggle {
    margin-right: auto;
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    font-size: 0.85rem;
  }

  button.toggle:hover {
    text-decoration: underline;
  }
`;

export const cornerListStyles = [focusRingStyles, list];
