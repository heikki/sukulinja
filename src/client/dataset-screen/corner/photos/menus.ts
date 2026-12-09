import { html, nothing } from 'lit';

import type { MenuItem } from '@/client/common/components/context-menu';
import type { Point } from '@/client/common/ui/pan-zoom';

import '@/client/common/components/context-menu';

// An open menu of the Photos view. `at` is relative to the view.
//
// - `photos`: the menu of a right-click on a thumbnail, for these Photos.
// - `origins`: the list of the Origins under the Origin button of the filter.
//   The button is the `opener` of the menu, so its click closes the menu.
export type PhotosMenu =
  | { photos: number[]; at: Point }
  | { origins: true; at: Point; opener: Element };

// The Photos of a right-click on one Photo. In the Choose mode, a right-click
// on a chosen Photo is for all the chosen Photos. A right-click on any other
// Photo is for that Photo only.
export function menuPhotos(
  photoId: number,
  choosing: boolean,
  chosen: ReadonlySet<number>
) {
  return choosing && chosen.has(photoId) ? [...chosen] : [photoId];
}

// The heading names the count, when the menu is for more than one Photo.
export function photosHeading(n: number) {
  return n === 1 ? null : `${n} photos`;
}

export function renderPhotosMenu(
  menu: PhotosMenu,
  items: MenuItem[],
  heading: string | null,
  close: () => void
) {
  if (items.length === 0) return nothing;
  return html`<sl-context-menu
    .items=${items}
    .heading=${heading}
    .at=${menu.at}
    .opener=${'opener' in menu ? menu.opener : null}
    @close=${close}
  ></sl-context-menu>`;
}
