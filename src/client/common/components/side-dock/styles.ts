import { css } from 'lit';

export const sideDockStyles = css`
  :host {
    position: relative;
    display: block;
    flex-shrink: 0;
    overflow: hidden;
    background: var(--card);
    border-right: 1px solid var(--border);
  }

  /* The layout is at full width, at the right edge of the dock. So the
     content slides in with the edge, and does not reflow as the dock grows. */
  .content {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    display: flex;
    flex-direction: column;
  }

  /* The slot fills the header. The slot sets its own padding, so a control
     in it can fill the whole area. */
  .header {
    display: flex;
    align-items: stretch;
    background: var(--card);
    color: var(--fg);
    border-bottom: 1px solid var(--border);
  }

  .heading {
    flex: 1;
    padding: 0.85rem 1rem 0.85rem 1.1rem;
    min-width: 0;
    font-size: 1.15rem;
    font-weight: 600;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }

  slot[name='header']::slotted(*) {
    flex: 1;
  }

  slot:not([name])::slotted(*) {
    flex: 1;
    min-height: 0;
  }

  .rail {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.75rem;
    /* The end of the vertical text is level with the top of the title text
       of a viewer. */
    padding: 1.375rem 0 0.75rem;
    background: var(--card);
    border: 0;
    color: var(--muted);
    font: inherit;
    cursor: pointer;
    transition: opacity 120ms ease;
  }

  .rail:hover {
    background: color-mix(in srgb, var(--accent) 8%, var(--card));
    color: var(--accent);
  }

  :host([open]) .rail {
    opacity: 0;
    pointer-events: none;
  }

  .rail-heading {
    writing-mode: vertical-rl;
    transform: rotate(180deg);
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--fg);
    white-space: nowrap;
  }

  .resize {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    width: 6px;
    padding: 0;
    background: none;
    border: 0;
    cursor: col-resize;
  }

  .resize:focus-visible {
    outline-offset: -2px;
  }

  .resize:hover,
  .resize.active {
    background: color-mix(in srgb, var(--accent) 40%, transparent);
  }
`;
