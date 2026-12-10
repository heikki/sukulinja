import { css } from 'lit';

import { silhouetteStyles } from '@/client/common/ui/avatars/silhouette';
import { focusRingStyles } from '@/client/common/ui/focus-ring';

// The labels are muted, in a separate column.
export const definitionListStyles = css`
  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 0.2rem 0.75rem;
    margin: 0;
  }

  dt {
    color: var(--muted);
  }

  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
`;

export const personPanelStyles = css`
  :host {
    display: block;
    overflow-y: auto;
    background: var(--card);
    font-size: 0.875rem;
    line-height: 1.4;
  }

  .body {
    padding: 0 1.1rem 2rem;
  }

  .body.muted {
    padding-top: 1rem;
  }

  /* The view of the last person. It becomes dim only when the next person
     is slow, so a quick change does not flash. */
  .body.stale {
    opacity: 0.55;
    transition: opacity 0.15s 0.2s;
  }

  section {
    margin: 0 -1.1rem;
    border-bottom: 1px solid var(--border);
  }

  .section-body {
    padding: 0 1.1rem 0.85rem;
  }

  h3 {
    margin: 0;
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--muted);
  }

  /* A section heading that shows or hides the section. Its chevron is at
     the far right, as on the header of the dock. It fills the band of the
     heading, so the full band gets the hover and the click. */
  button.toggle {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    padding: 0.85rem 1.1rem;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    letter-spacing: inherit;
    text-transform: inherit;
    text-align: left;
    cursor: pointer;
  }

  button.toggle::after {
    content: '›';
    font-size: 1rem;
    font-weight: 400;
    line-height: 1;
    transition: transform 0.2s cubic-bezier(0.33, 1, 0.68, 1);
  }

  button.toggle[aria-expanded='true']::after {
    transform: rotate(90deg);
  }

  button.toggle:hover {
    color: var(--fg);
  }

  button.toggle:focus-visible {
    outline: var(--focus-ring);
    outline-offset: -2px;
  }

  .muted {
    color: var(--muted);
  }

  /* Each household after the first has a line above it. */
  .family + .family {
    margin-top: 0.5rem;
    padding-top: 0.5rem;
    border-top: 1px solid var(--border);
  }

  /* A person of the household. Their relation is in a separate column, so
     the names align. It has a tint across the width of the panel, as a
     source does, because a click picks them. */
  .relative {
    display: flex;
    gap: 0.75rem;
    width: calc(100% + 2.2rem);
    margin: 0 -1.1rem;
    padding: 0.3rem 1.1rem;
    border: 0;
    background: none;
    color: var(--fg);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .relative:hover {
    background: color-mix(in srgb, var(--accent) 7%, var(--card));
  }

  .relative:focus-visible {
    outline-offset: -2px;
  }

  .relation {
    flex: none;
    width: 5.5rem;
    color: var(--muted);
  }

  .person {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .life {
    color: var(--muted);
    font-size: 0.8rem;
  }

  .life .cross {
    font-size: 1.15em;
  }

  /* The Photos as square thumbnails, cut to fill. The Photo of the Photo
     viewer has a ring in accent. */
  .photos {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(4.5rem, 1fr));
    gap: 0.4rem;
  }

  button.photo {
    aspect-ratio: 1;
    padding: 0;
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--bg);
    cursor: pointer;
  }

  button.photo:hover {
    border-color: var(--accent);
  }

  button.photo.viewing {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  button.photo img {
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

  button.photo.drop-before {
    box-shadow: -4px 0 0 0 var(--accent);
  }

  button.photo.drop-after {
    box-shadow: 4px 0 0 0 var(--accent);
  }
`;

export const personHeaderStyles = [
  focusRingStyles,
  silhouetteStyles,
  css`
    :host {
      --name-size: 1.15rem;
      --name-leading: 1.3;
      --line-size: 0.8rem;
      --line-leading: 1.4;
      --lines-gap: 0.2rem;
      --pad-y: 0.85rem;
      display: flex;
      min-width: 0;
    }

    /* The button fills the header of the dock. Its content has the height
       of a name over birth and death lines. So the header has the same
       height for the living, with their lines in the centre next to the
       portrait. */
    .edit {
      flex: 1;
      box-sizing: border-box;
      display: flex;
      align-items: center;
      gap: 0.85rem;
      min-width: 0;
      min-height: calc(
        2 * var(--pad-y) + var(--name-size) * var(--name-leading) +
          var(--lines-gap) + 2 * var(--line-size) * var(--line-leading)
      );
      padding: var(--pad-y) 1rem var(--pad-y) 1.1rem;
      background: none;
      border: 0;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
    }

    .edit:hover {
      background: color-mix(in srgb, var(--accent) 8%, var(--card));
    }

    .edit:focus-visible {
      outline-offset: -2px;
    }

    .portrait {
      flex: none;
      width: 56px;
      height: 56px;
      border-radius: 50%;
      object-fit: cover;
    }

    .who {
      min-width: 0;
    }

    .name {
      display: block;
      font-size: var(--name-size);
      font-weight: 600;
      line-height: var(--name-leading);
      overflow-wrap: anywhere;
    }

    .lines {
      display: grid;
      grid-template-columns: max-content 1fr;
      gap: 0 0.6rem;
      margin: var(--lines-gap) 0 0;
      font-size: var(--line-size);
      line-height: var(--line-leading);
    }

    .label {
      color: var(--muted);
    }

    .value {
      overflow-wrap: anywhere;
    }

    .value.unknown {
      color: var(--muted);
    }
  `
];
