import { css } from 'lit';

// The own styles of the Scan viewer, over the styles of the viewer: the
// thumbnail and the frame.
export const scanViewerStyles = css`
  /* The full Image as it comes over its blurred thumbnail. */
  .stage img.fade {
    transition: opacity 0.35s ease-out;
  }

  /* A thumbnail is a 250px image with a scale of thirty. With a blur, its
     pixels look like a soft preview. */
  .stage img.thumb {
    filter: blur(1.5px);
  }

  .frame {
    position: absolute;
    top: 0;
    left: 0;
    transform-origin: 0 0;
    background: var(--card);
  }
`;

// Over the styles of the foot bar. The count keeps space for four digits, so
// the width is the same for all Volumes.
export const scanNavStyles = css`
  /* Without a frame, as the close button is. A tint shows them on hover. */
  button {
    border-color: transparent;
    background: none;
    color: var(--muted);
  }

  /* The shown Volume is on the old Astia filming, and is read-only. */
  button.old-filming {
    border-color: var(--accent);
    color: var(--accent);
  }

  button:hover:not(:disabled) {
    border-color: transparent;
    background: color-mix(in srgb, var(--fg) 8%, transparent);
    color: var(--fg);
  }

  /* The button of a held arrow key: a quiet press, not the accent of the
     hover. */
  button.pressed:not(:disabled) {
    background: color-mix(in srgb, var(--fg) 10%, var(--card));
  }

  /* Four digits, without the spinner. The arrows next to it step. */
  input {
    width: calc(4ch + 0.8rem);
    appearance: textfield;
    font-variant-numeric: tabular-nums;
  }

  input::-webkit-inner-spin-button,
  input::-webkit-outer-spin-button {
    margin: 0;
    appearance: none;
  }

  .count {
    min-width: 7ch;
    font-variant-numeric: tabular-nums;
  }
`;

// The stage with no shown Volume: its note, and the Volume list over it.
export const scanEmptyStyles = css`
  :host {
    position: relative;
    flex: 1;
    min-width: 0;
    overflow: hidden;
  }

  .note {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    padding: 1rem;
    color: var(--muted);
    text-align: center;
  }

  .why {
    color: var(--fg);
    font-weight: 600;
  }

  .hint {
    max-width: 24rem;
  }
`;
