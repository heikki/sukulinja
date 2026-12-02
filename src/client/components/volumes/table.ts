import { css, html, nothing, svg } from 'lit';
import type { TemplateResult } from 'lit';

import type { VolumesRow } from '@/common/types';

import { cornerListStyles } from '../corner-panel/list-styles';
import {
  citedOf,
  diskCell,
  diskLine,
  groupByArchive,
  pagesCell,
  seriesName,
  volumeCode,
  yearsText
} from './helpers';
import type { ArchiveGroup } from './helpers';

export const DOWNLOAD_ICON = svg`<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v12" /><path d="m6 11 6 6 6-6" /><path d="M5 20h14" /></svg>`;
export const STOP_ICON = svg`<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2" /></svg>`;
export const TRASH_ICON = svg`<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16" /><path d="M10 11v6" /><path d="M14 11v6" /><path d="M6 7l1 13h10l1-13" /><path d="M9 7V4h6v3" /></svg>`;
// A full circle: complete on this computer.
const WHOLE_ICON = svg`<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="7" /></svg>`;
// A dashed circle: in the offload folder.
const AWAY_ICON = svg`<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="7" stroke-dasharray="3 3.3" /></svg>`;
// The current location of the Volume. On hover or focus, the location after the
// action.
function swapIcon(now: unknown, next: unknown) {
  return html`<span class="now">${now}</span><span class="next">${next}</span>`;
}
export const OFFLOAD_ICON = swapIcon(WHOLE_ICON, AWAY_ICON);
export const BRING_BACK_ICON = swapIcon(AWAY_ICON, WHOLE_ICON);
// A line that leaves the list.
export const UNLIST_ICON = svg`<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h16" /><path d="M4 12h9" /><path d="M4 18h9" /><path d="M16 15h5" /></svg>`;

export interface BookTable {
  books: VolumesRow[];
  // True when its Cited column counts the Citations of every dataset. Else it
  // counts the Citations of this dataset.
  everyTree: boolean;
  // The marked Volume of the Scan viewer, if any.
  shown: string | null;
  // The buttons at the end of the row of each Volume.
  acts: (book: VolumesRow) => TemplateResult[];
  open: (book: VolumesRow) => void;
  // Its menu. A right-click on its row opens it.
  menu: (book: VolumesRow, e: MouseEvent) => void;
}

// The number of Citations of the dataset, or of every dataset, that link into
// it.
function citedCell(book: VolumesRow, everyTree: boolean) {
  const cited = citedOf(book, everyTree);
  return cited === 0 ? html`<span class="count">–</span>` : cited;
}

function pagesOf(book: VolumesRow) {
  const { text, title } = pagesCell(book.pages);
  return html`<span title=${title}>${text}</span>`;
}

function renderBook(table: BookTable, book: VolumesRow) {
  return html`<tr
    class="book ${book.digitized ? '' : 'off'} ${book.id === table.shown ? 'shown' : ''}"
    aria-current=${book.id === table.shown ? 'true' : nothing}
    @click=${() => {
      if (book.digitized) table.open(book);
    }}
    @contextmenu=${(e: MouseEvent) => {
      table.menu(book, e);
    }}
  >
    <td class="code" title=${book.label}>${volumeCode(book.label)}</td>
    <td class="muted">${seriesName(book.kind)}</td>
    <td class="muted">${yearsText(book.years)}</td>
    <td class="num">${citedCell(book, table.everyTree)}</td>
    <td class="num">${pagesOf(book)}</td>
    <td class="muted disk" title=${diskLine(book)}>${diskCell(book)}</td>
    <td
      class="acts"
      @click=${(e: Event) => {
        e.stopPropagation();
      }}
    >
      ${table.acts(book)}
    </td>
  </tr>`;
}

function renderGroup(table: BookTable, g: ArchiveGroup<VolumesRow>) {
  return html`<tbody>
    <tr class="archive">
      <td colspan="7">
        ${g.archive ?? 'Not in your parishes'}
        <span class="count">${g.books.length}</span>
      </td>
    </tr>
    ${g.books.map((b) => renderBook(table, b))}
  </tbody>`;
}

// The Volumes as a table by archive, by series and years in each archive, with
// the part on disk. A click on a row opens its Volume.
export function renderBookTable(table: BookTable) {
  return html`<div class="table">
    <table>
      <thead>
        <tr>
          <th>Volume</th>
          <th>Series</th>
          <th>Years</th>
          <th class="num">Cited</th>
          <th class="num">Page numbers</th>
          <th class="num">Downloaded</th>
          <th></th>
        </tr>
      </thead>
      ${groupByArchive(table.books).map((g) => renderGroup(table, g))}
    </table>
  </div>`;
}

// An icon button at the end of a row.
export function actButton(
  label: string,
  icon: unknown,
  run: () => void,
  {
    title = label,
    disabled = false,
    pressed = null,
    kind = '',
    onHint
  }: {
    title?: string;
    disabled?: boolean;
    pressed?: boolean | null;
    // A class for its colour.
    kind?: string;
    // Gets a call before its title shows, on hover or focus.
    onHint?: () => void;
  } = {}
) {
  return html`<button
    class="act ${kind}"
    aria-label=${label}
    aria-pressed=${pressed === null ? nothing : String(pressed)}
    title=${title}
    ?disabled=${disabled}
    @click=${run}
    @mouseenter=${onHint}
    @focus=${onHint}
  >
    ${icon}
  </button>`;
}

// The place of an icon button in a row without that button.
export const EMPTY_SLOT = html`<span class="slot" aria-hidden="true"></span>`;

// Scrolls the table in `root` to put the row of the shown Volume in the centre.
// The result is false when that row is not there yet.
export function revealShown(root: ShadowRoot | null) {
  if (root === null) return false;
  const row = root.querySelector<HTMLElement>('tr[aria-current="true"]');
  const box = root.querySelector<HTMLElement>('div.table');
  if (row === null || box === null) return false;
  const at = row.getBoundingClientRect();
  const from = at.top - box.getBoundingClientRect().top;
  box.scrollTop += from - (box.clientHeight - at.height) / 2;
  return true;
}

// Keeps the name of an archive under the column headers, for any header height,
// while its Volumes scroll.
export function pinUnderHead(root: ShadowRoot | null) {
  const head = root?.querySelector<HTMLElement>('thead');
  const box = root?.querySelector<HTMLElement>('div.table');
  if (
    head === null ||
    head === undefined ||
    box === null ||
    box === undefined
  ) {
    return;
  }
  // One pixel under them, because their height can be fractional.
  box.style.setProperty(
    '--head',
    `${head.getBoundingClientRect().height - 1}px`
  );
}

// A note under the table, or nothing.
export function renderRefused(refused: string | null) {
  return refused === null ? nothing : html`<p class="refused">${refused}</p>`;
}

export const bookTableStyles = [
  cornerListStyles,
  css`
    .bar {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      margin: 0.35rem 0 0.85rem;
    }

    .bar input {
      flex: 1;
      min-width: 0;
      padding: 0.3rem 0.5rem;
      border: 1px solid var(--border);
      border-radius: 6px;
      background: var(--bg);
      color: var(--fg);
      font: inherit;
      font-size: 0.85rem;
    }

    button.act {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 1.6rem;
      height: 1.6rem;
      padding: 0;
      vertical-align: middle;
      border: 1px solid var(--border);
      border-radius: 6px;
      background: none;
      color: var(--fg);
      font-size: 0.8rem;
    }

    button.act[aria-pressed='true'] {
      border-color: var(--accent);
      background: color-mix(in srgb, var(--accent) 18%, transparent);
      color: var(--accent);
    }

    button.act:hover,
    button.add:hover {
      border-color: var(--accent);
      color: var(--accent);
    }

    /* It gets the colour of its action only on hover or focus. An offload
       has the accent, as every button does, and a removal has the danger
       colour. A removal from only the list is muted. */
    button.act.unlist {
      color: var(--muted);
    }

    button.act.remove:is(:hover, :focus-visible) {
      border-color: var(--danger);
      color: var(--danger);
    }

    button.act .now,
    button.act .next {
      display: inline-flex;
    }

    button.act .next,
    button.act:is(:hover, :focus-visible):not(:disabled) .now {
      display: none;
    }

    button.act:is(:hover, :focus-visible):not(:disabled) .next {
      display: inline-flex;
    }

    button.act:disabled {
      opacity: 0.35;
      cursor: default;
    }

    button.act:disabled:hover {
      border-color: var(--border);
      color: var(--fg);
    }

    button.add {
      flex: none;
      padding: 0.3rem 0.65rem;
      border: 1px solid var(--accent);
      border-radius: 6px;
      background: none;
      color: var(--accent);
      font-size: 0.85rem;
    }

    /* Its scrollbar is in the margin of the panel, away from the buttons.
       The buttons stay in line with the bar above. */
    .table {
      flex: 1;
      min-height: 0;
      overflow: auto;
      margin-right: -1rem;
      padding-right: 1rem;
      /* An exact clip at its edge. Else WebKit shows one pixel of the rows
         above it at some scroll positions. */
      clip-path: inset(0);
    }

    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.85rem;
    }

    th {
      position: sticky;
      top: 0;
      z-index: 2;
      padding: 0.3rem 0.3rem;
      background: var(--card);
      color: var(--muted);
      font-size: 0.7rem;
      font-weight: 500;
      letter-spacing: 0.04em;
      text-align: left;
      text-transform: uppercase;
      /* Not a border, because a collapsed border does not draw with a
         sticky cell. */
      box-shadow: inset 0 -1px 0 var(--border);
    }

    td {
      padding: 0.3rem 0.3rem;
      border-bottom: 1px solid color-mix(in srgb, var(--fg) 6%, transparent);
      white-space: nowrap;
    }

    /* Its edges align with the bar above and the line below. The headers
       and the name of an archive start at the left edge. Its Volumes have
       an indent under it. The buttons go to the right edge. */
    th:first-child {
      padding-left: 0;
    }

    td:first-child {
      padding-left: 0.5rem;
    }

    th:last-child,
    td:last-child {
      padding-right: 0;
    }

    /* Under the headers while its Volumes scroll. */
    tr.archive td {
      position: sticky;
      top: var(--head, 0);
      z-index: 1;
      background: var(--card);
      padding-top: 0.75rem;
      padding-left: 0;
      font-weight: 600;
      border-bottom: 0;
      white-space: normal;
    }

    tr.book {
      cursor: pointer;
    }

    tr.book:hover {
      background: color-mix(in srgb, var(--fg) 6%, transparent);
    }

    /* The Volume of the Scan viewer. */
    tr.book.shown {
      background: color-mix(in srgb, var(--accent) 14%, transparent);
    }

    tr.book.off {
      cursor: default;
      color: var(--muted);
    }

    /* A label with no code is cut. Its title has the full label. */
    td.code {
      max-width: 9rem;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    td.num,
    th.num {
      text-align: right;
    }

    /* The line of a download is long. It wraps before the buttons move. */
    td.disk {
      min-width: 5rem;
      white-space: normal;
      text-align: right;
    }

    td.muted,
    .count {
      color: var(--muted);
      font-weight: 400;
    }

    td.acts {
      text-align: right;
    }

    td.acts > * + * {
      margin-left: 0.25rem;
    }

    /* A row without that button keeps its place, so each button stays in
       its column. */
    span.slot {
      display: inline-block;
      width: 1.6rem;
      height: 1.6rem;
      vertical-align: middle;
    }

    p.summary {
      margin: 0.5rem 0 0;
      color: var(--muted);
      font-size: 0.8rem;
    }

    p.refused {
      margin: 0.5rem 0 0;
      color: var(--danger);
      font-size: 0.85rem;
    }
  `
];
