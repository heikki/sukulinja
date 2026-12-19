// The menu of a dataset row on the chooser. It holds the items Rename,
// Duplicate, Export and Delete behind a button. So the row shows only its name.

import { html, nothing, svg } from 'lit';

import type { MenuItem } from '@/client/common/components/context-menu';
import { currentTargetOf } from '@/client/common/ui/event-target';
import type { Point } from '@/client/common/ui/pan-zoom';
import type { DatasetInfo } from '@/shared/types';

import '@/client/common/components/context-menu';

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

export interface RowMenu {
  dataset: DatasetInfo;
  at: Point;
  opener: Element;
}

export interface RowMenuActions {
  rename: (dataset: DatasetInfo) => void;
  duplicate: (dataset: DatasetInfo) => void;
  export: (dataset: DatasetInfo) => void;
  delete: (dataset: DatasetInfo) => void;
}

// An outdated dataset does not open. So the menu gives only the Delete item.
function menuItems(d: DatasetInfo, on: RowMenuActions): MenuItem[] {
  const { name, detail } = EXPORT_FORMAT;
  function item(label: string, run: (dataset: DatasetInfo) => void) {
    return {
      label,
      run: () => {
        run(d);
      }
    };
  }
  const remove = item('Delete…', on.delete);
  if (d.outdated !== null) return [remove];
  return [
    item('Rename…', on.rename),
    item('Duplicate…', on.duplicate),
    item(`Export ${name} (${detail})`, on.export),
    remove
  ];
}

// Opens the menu under the right edge of the button, in the coordinates of
// `host`. Or it closes the menu of this row. The button is the opener of the
// menu. Else the menu would close on the press and open again on the click.
export function menuButton(
  d: DatasetInfo,
  menu: RowMenu | null,
  host: HTMLElement,
  set: (menu: RowMenu | null) => void
) {
  const open = menu?.dataset.slug === d.slug;
  return html`<button
    class="icon"
    aria-label=${`More for ${d.displayName}`}
    aria-haspopup="menu"
    aria-expanded=${open ? 'true' : 'false'}
    @click=${(e: Event) => {
      if (open) {
        set(null);
        return;
      }
      const opener = currentTargetOf(e, HTMLElement);
      const button = opener.getBoundingClientRect();
      const box = host.getBoundingClientRect();
      set({
        dataset: d,
        at: { x: button.right - box.left, y: button.bottom - box.top + 4 },
        opener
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
    .opener=${menu.opener}
    @close=${close}
  ></sl-context-menu>`;
}
