import { css } from 'lit';

import { scrollbarInMargin } from '@/client/common/components/corner-panel/list-styles';

// The Photos view: its bar, the grid of thumbnails, the Choose mode and the
// foot.
export const photosStyles = css`
  /* The menus are at points in the view. */
  :host {
    position: relative;
  }

  /* The frame of a drop has space around the content of the view. */
  .drop-hint {
    inset: -0.5rem;
  }

  /* A line under the bar, as the line over the foot. */
  .bar {
    margin-bottom: 0;
    padding-bottom: 0.75rem;
    border-bottom: 1px solid var(--border);
  }

  /* The bar has no text filter, so Add photos is at the end of the bar. */
  .bar button.add {
    margin-left: auto;
  }

  /* A long title of an Origin ends with an ellipsis. */
  .modes {
    min-width: 0;
  }

  .modes button.origin {
    min-width: 0;
    max-width: 12rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .modes button:disabled {
    opacity: 0.45;
    cursor: default;
  }

  button.add:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .grid {
    position: relative;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr));
    align-content: start;
    gap: 0.75rem 0.5rem;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    /* Space for the ring of the shown Photo. The grid goes down to the line
       over the foot, with the same space at its top and its bottom. */
    margin: 0 -0.25rem;
    padding: 0.75rem 0.25rem;
    ${scrollbarInMargin}
  }

  /* The text fills the list, so the foot stays at the bottom. */
  p.muted {
    flex: 1;
    margin-top: 0.75rem;
  }

  button.photo {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    padding: 0;
    border: 0;
    background: none;
    color: var(--muted);
    font-size: 0.8rem;
    text-align: left;
    /* A scroll to the shown Photo keeps the space of the grid around it. So
       its ring stays fully in the view. */
    scroll-margin-block: 0.75rem;
  }

  .thumb {
    position: relative;
    aspect-ratio: 1;
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--bg);
  }

  button.photo:hover .thumb {
    border-color: var(--accent);
  }

  button.photo.viewing .thumb,
  button.photo[aria-pressed='true'] .thumb {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .thumb img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  /* A drag on the Timeline: the dragged Photo fades, and a line shows where
     the drop puts it. */
  button.photo.dragged {
    opacity: 0.4;
  }

  /* The line is in the gap of the grid, at the side of the thumbnail. It
     stays in the padding of the grid, so the first column shows it too. It
     covers the ring of the shown Photo. */
  button.photo.drop-before,
  button.photo.drop-after {
    position: relative;
  }

  button.photo.drop-before::before,
  button.photo.drop-after::before {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    z-index: 1;
    width: 3px;
    border-radius: 2px;
    background: var(--accent);
  }

  button.photo.drop-before::before {
    left: -4px;
  }

  button.photo.drop-after::before {
    right: -4px;
  }

  /* The mark of a Photo in the Choose mode, filled when it is chosen. */
  .check {
    position: absolute;
    top: 0.3rem;
    right: 0.3rem;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 1.1rem;
    height: 1.1rem;
    border: 1.5px solid white;
    border-radius: 50%;
    background: rgb(0 0 0 / 30%);
    color: white;
    font-size: 0.7rem;
    line-height: 1;
  }

  button.photo[aria-pressed='true'] .check {
    border-color: var(--accent);
    background: var(--accent);
  }

  /* The thumbnail under a drag of one picture, which a drop replaces. */
  .replace {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 2px dashed var(--accent);
    border-radius: 6px;
    background: rgb(0 0 0 / 55%);
    color: white;
    font-size: 0.8rem;
  }

  .grid.choosing {
    user-select: none;
  }

  /* The rectangle of a drag in the Choose mode. */
  .lasso {
    position: absolute;
    border: 1px solid var(--accent);
    border-radius: 2px;
    background: color-mix(in srgb, var(--accent) 15%, transparent);
    pointer-events: none;
  }

  input[type='file'] {
    display: none;
  }

  p.refused {
    margin: 0.5rem 0;
    color: var(--danger);
    font-size: 0.85rem;
  }

  .foot p {
    margin: 0 auto 0 0;
    color: var(--muted);
    font-size: 0.85rem;
  }

  /* The actions of the foot look like links, so the foot stays one line
         high. */
  button.link {
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    font-size: 0.85rem;
  }

  button.link:hover {
    text-decoration: underline;
  }

  button.link:disabled {
    color: var(--muted);
    text-decoration: none;
    cursor: default;
  }
`;
