import { css } from 'lit';

// The styles of Sources. Each source is a row across the width of the panel,
// under the heading of its group. It has a tint when a click on it has an
// action. It is marked when the Scan viewer shows it.
export const personSourcesStyles = css`
  :host {
    display: block;
  }

  /* A group of sources, with its name as written. It is different from the
     small capitals of the sections. */
  /* 1.2rem above each. The margin of the first includes the padding of the
     heading. The others include the padding of the row above. */
  h4 {
    margin: 0.75rem 0 0.5rem;
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--fg);
  }

  h4:first-child {
    margin-top: 0.35rem;
  }

  /* A source, with a tint across the width of the panel when a click on it
     has an action. */
  .source {
    position: relative;
    margin: 0 -1.1rem;
    padding: 0.45rem 1.1rem;
  }

  /* Under the heading of a group, its sources have an indent. */
  h4 ~ .source {
    padding-left: 1.85rem;
  }

  .source.active {
    cursor: pointer;
  }

  .source.active:hover {
    background: color-mix(in srgb, var(--accent) 7%, var(--card));
  }

  /* The source of the Scan viewer. It has the same mark as the own row in
     "People here": an accent bar at the edge on the page background. */
  .source.viewing {
    background: var(--bg);
  }

  /* The open source of the viewer while the viewer shows no Image of the
     source, after a move away or with no Image. It is still on the page
     background, but without the bar. So a Citation placed there clearly
     belongs to this source. */
  .source.elsewhere {
    background: var(--bg);
  }

  .source.viewing::before {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    width: 3px;
    background: var(--accent);
  }

  /* The lines of the source, and its chevron in the centre next to them. */
  .top {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .lines {
    flex: 1;
    min-width: 0;
  }

  button.title {
    display: block;
    width: 100%;
    min-width: 0;
    padding: 0;
    border: 0;
    background: none;
    color: color-mix(in srgb, var(--fg) 80%, var(--muted));
    font: inherit;
    font-size: 0.825rem;
    text-align: left;
    cursor: inherit;
  }

  /* The name of a Volume stays on one line. */
  .linked button.title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* The whole source has a ring when its title has the focus. */
  button.title:focus-visible {
    outline: none;
  }

  .source:has(button.title:focus-visible) {
    outline: var(--focus-ring);
    outline-offset: -2px;
  }

  /* It supports no Fact of the person yet. */
  .unsupporting button.title {
    color: var(--muted);
  }

  button.title[aria-current] {
    color: var(--fg);
    font-weight: 600;
  }

  /* Shows or hides the record of the source. */
  button.fold {
    flex: none;
    width: 1.25rem;
    padding: 0;
    border: 0;
    background: none;
    color: var(--muted);
    font: inherit;
    font-size: 1rem;
    line-height: 1.25;
    cursor: pointer;
  }

  button.fold::after {
    content: '›';
    display: inline-block;
    transition: transform 0.2s cubic-bezier(0.33, 1, 0.68, 1);
  }

  button.fold[aria-expanded='true']::after {
    transform: rotate(90deg);
  }

  button.fold:hover {
    color: var(--accent);
  }

  .record {
    cursor: auto;
  }

  .source .who {
    margin-top: 0.5rem;
  }

  .who {
    margin: 0.15rem 0 0.4rem;
    font-weight: 600;
  }

  .text {
    margin: 0.25rem 0 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .household {
    margin-top: 0.6rem;
    color: var(--muted);
  }

  table {
    margin-top: 0.35rem;
    border-collapse: collapse;
    width: 100%;
  }

  td {
    padding: 0.1rem 0.5rem 0.1rem 0;
    vertical-align: top;
  }

  td:first-child,
  td:last-child {
    color: var(--muted);
    white-space: nowrap;
  }

  /* The entry on the left, and the find method of its Image on the
     right. */
  .status {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-top: 0.2rem;
  }

  /* Under the name of the Volume, in a quieter tone. */
  .entry {
    color: var(--muted);
    font-size: 0.8rem;
  }

  .status .chip {
    margin-left: auto;
  }

  .chip {
    padding: 0.05rem 0.45rem;
    border-radius: 999px;
    font-size: 0.75rem;
    background: color-mix(in srgb, var(--fg) 8%, transparent);
    color: var(--muted);
  }

  /* A less certain Link has a louder chip. A Marked Link is plain, a Match
     is orange, and an Estimate is red. The label still names it. */
  .chip[data-certainty='match'] {
    --tone: var(--caution);
  }

  .chip[data-certainty='estimated'] {
    --tone: var(--danger);
  }

  .chip:is([data-certainty='match'], [data-certainty='estimated']) {
    background: color-mix(in srgb, var(--tone) 16%, transparent);
    color: var(--tone);
  }

  /* The search for the archive of the parish in Astia, its change, and the
     delete of the Citation. They are quiet text buttons, one on each
     line. */
  button.delete {
    display: block;
    margin-top: 0.4rem;
    padding: 0;
    border: 0;
    background: none;
    color: var(--danger);
    font: inherit;
    cursor: pointer;
  }

  button.delete:hover {
    text-decoration: underline;
  }

  /* Next to Edit text, in its row. */
  .actions {
    display: contents;
  }

  .actions .finding {
    flex-basis: 100%;
  }

  button.archive {
    margin-top: 0.4rem;
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    font: inherit;
    cursor: pointer;
  }

  button.archive:hover {
    text-decoration: underline;
  }

  .finding {
    margin-top: 0.5rem;
  }

  .finding .hint {
    margin: 0 0 0.35rem;
    color: var(--muted);
    font-size: 0.85rem;
  }

  a {
    color: var(--accent);
    text-decoration: none;
  }

  a:hover {
    text-decoration: underline;
  }
`;
