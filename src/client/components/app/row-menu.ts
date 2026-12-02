// The menu of a dataset row on the chooser. It holds the export behind a
// button, so the row shows only its name and its most important actions.

import { html, nothing, svg } from 'lit';

import type { Point } from '@/client/pan-zoom';
import type { DatasetInfo } from '@/common/types';

import '../context-menu';

import type { MenuItem } from '../context-menu';
import { EXPORT_FORMAT } from './exports';

const MENU_ICON = html`<svg viewBox="0 0 16 16" aria-hidden="true">
  ${svg`
    <path
      d="M 3 4.5 H 13 M 3 8 H 13 M 3 11.5 H 13"
      fill="none"
      stroke="currentColor"
      stroke-width="1.3"
      stroke-linecap="round"
    />
  `}
</svg>`;

// An open menu: its dataset, and the corner in the host that it opens from.
export interface RowMenu {
  dataset: DatasetInfo;
  at: Point;
}

export interface RowMenuActions {
  export: (dataset: DatasetInfo) => void;
}

function menuItems(d: DatasetInfo, on: RowMenuActions): MenuItem[] {
  const { name, detail } = EXPORT_FORMAT;
  return [
    {
      label: `Export ${name} (${detail})`,
      run: () => {
        on.export(d);
      }
    }
  ];
}

function stop(e: Event) {
  e.stopPropagation();
}

// Opens the menu under the right edge of the button, in the coordinates of
// `host`. Or it closes the menu of this row. The button stops its press from
// the open menu. Else the menu would close on the press and open again on the
// click.
export function menuButton(
  d: DatasetInfo,
  menu: RowMenu | null,
  host: HTMLElement,
  set: (menu: RowMenu | null) => void
) {
  // An outdated dataset does not open, so an export is not possible.
  if (d.outdated !== null) return nothing;
  const open = menu?.dataset.slug === d.slug;
  return html`<button
    class="icon"
    aria-label=${`More for ${d.displayName}`}
    aria-haspopup="menu"
    aria-expanded=${open ? 'true' : 'false'}
    @mousedown=${stop}
    @click=${(e: Event) => {
      if (open) {
        set(null);
        return;
      }
      const button = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const box = host.getBoundingClientRect();
      set({
        dataset: d,
        at: { x: button.right - box.left, y: button.bottom - box.top + 4 }
      });
    }}
  >
    ${MENU_ICON}
  </button>`;
}

export function renderRowMenu(
  menu: RowMenu | null,
  on: RowMenuActions,
  close: () => void
) {
  if (menu === null) return nothing;
  return html`<sl-context-menu
    .items=${menuItems(menu.dataset, on)}
    .at=${menu.at}
    .alignRight=${true}
    @close=${close}
  ></sl-context-menu>`;
}
