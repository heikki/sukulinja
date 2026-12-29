import { html, nothing } from 'lit';

import { ALL_PHOTOS, NO_PEOPLE } from '@/client/common/state/photos';
import type { PhotoFilter, Photos } from '@/client/common/state/photos';
import { currentTargetOf } from '@/client/common/ui/event-target';

// The text of the view when the filter hides each Photo.
export function noneShown(filter: PhotoFilter) {
  if ('noPeople' in filter) return 'Every photo has people.';
  return 'origin' in filter && filter.origin === null
    ? 'Every photo has an origin.'
    : 'No photos have this origin.';
}

// The mode switch of the bar: All | No people | No origin | the Origin button.
// The Origin button shows the title of the Origin of the filter, and
// `toggleOrigins` opens the list of the Origins at it.
export function renderFilter(
  photos: Photos,
  toggleOrigins: (opener: Element) => void
) {
  const filter = photos.filter.get();
  const title = 'origin' in filter ? filter.origin : null;
  const modes = [
    { label: 'All', to: ALL_PHOTOS, on: 'all' in filter },
    { label: 'No people', to: NO_PEOPLE, on: 'noPeople' in filter },
    {
      label: 'No origin',
      to: { origin: null },
      on: 'origin' in filter && title === null
    }
  ];
  return html`<div class="modes" role="group" aria-label="Photos shown">
    ${modes.map(
      ({ label, to, on }) =>
        html`<button
          aria-pressed=${String(on)}
          @click=${() => {
            photos.setFilter(to);
          }}
        >
          ${label}
        </button>`
    )}
    <button
      class="origin"
      aria-pressed=${String(title !== null)}
      aria-haspopup="menu"
      title=${title ?? nothing}
      ?disabled=${photos.origins.get().length === 0}
      @click=${(e: Event) => {
        toggleOrigins(currentTargetOf(e, Element));
      }}
    >
      ${title ?? 'Origin'} ▾
    </button>
  </div>`;
}
