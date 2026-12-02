import { css, unsafeCSS } from 'lit';

// The styles of the edit of the Link of a source: the pane next to the scan for
// the edit of a pending Box, Cancel and Save at its foot, and the Box edit
// layer.

// The width of the pane next to the scan. People here (people.ts) and its
// replacement while a Box is pending use it. So the scan keeps its space and
// its zoom in both cases. It is wide enough for the fields of an Entry.
export const PANE_PX = 352;

// A pane as People here is: its title, the fields that scroll under it, and the
// buttons at its foot.
export const scanPaneStyles = css`
  :host {
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    width: ${unsafeCSS(PANE_PX)}px;
    min-height: 0;
    background: var(--card);
    border-left: 1px solid var(--border);
    font-size: 0.875rem;
    line-height: 1.4;
  }

  /* The height of the header of People here. Its chevron sets the line. */
  h2 {
    margin: 0;
    padding: 0.5rem 0.75rem;
    line-height: 1.4rem;
    border-bottom: 1px solid var(--border);
    font-size: 0.875rem;
    font-weight: 600;
  }

  .body {
    display: grid;
    flex: 1;
    align-content: start;
    gap: 0.6rem;
    min-height: 0;
    overflow-y: auto;
    padding: 0.9rem 1rem;
  }

  /* Directly under its fields. It stays visible at the foot of the pane
     when the fields are longer than the pane. */
  sl-scan-edit {
    position: sticky;
    bottom: 0;
    margin: 0 -1rem -0.9rem;
    padding: 0.6rem 1rem 0.9rem;
    background: var(--card);
  }
`;

// The foot of the pane, on the shared styles of the edit actions. The buttons
// are at the end, as in a modal. A refusal or a question is above them.
export const scanEditStyles = css`
  :host {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
  }

  p {
    flex-basis: 100%;
  }
`;

// Over the whole stage. Presses go through to the scan, except on its own
// parts. It has no stacking context of its own, so its parts stack with the
// parts of the viewer: the pending Box under the nav (2), with the menus over
// it.
export const scanLayerStyles = css`
  :host {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  sl-ask,
  sl-context-menu,
  sl-volume-picker {
    pointer-events: auto;
  }
`;
