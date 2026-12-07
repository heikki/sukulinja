import { html } from 'lit';

import { faceHref } from '@/client/common/ui/avatars/cache';
import type { TimelineDrag } from '@/client/common/ui/timeline-drag';
import type { PhotoRow } from '@/shared/types';

interface Urls {
  thumb: (path: string) => string;
  media: (path: string) => string;
}

// The image of the tile of `p`. It is the face of the person from their Tag,
// with the same crop as their portrait. It is the whole photo when they have no
// Tag on it, or when the crop failed. During the crop, it shows nothing, so the
// whole photo does not jump to the face.
function tileSrc(p: PhotoRow, personId: number, urls: Urls) {
  const box = p.people.find((x) => x.personId === personId)?.box ?? null;
  if (box === null) return urls.thumb(p.path);
  const face = faceHref(urls.media(p.path), box);
  if (face === 'failed') return urls.thumb(p.path);
  return face === 'cropping' ? null : face.cropped;
}

// A click opens one in the Photo viewer, and the steps then go through these
// Photos. The shown Photo is marked. A drag moves a Photo on the Timeline.
export function renderPhotos(
  photos: PhotoRow[],
  { personId, shown }: { personId: number; shown: number | null },
  {
    open,
    drag,
    ...urls
  }: Urls & {
    open: (p: PhotoRow) => void;
    drag: TimelineDrag;
  }
) {
  return html`<div class="photos">
    ${photos.map((p, i) => {
      const src = tileSrc(p, personId, urls);
      const on = drag.on(p.id);
      return html`<button
        class="photo ${p.id === shown ? 'viewing' : ''} ${drag.mark(p.id)}"
        aria-current=${p.id === shown ? 'true' : 'false'}
        aria-label=${`Photo ${i + 1}`}
        draggable="true"
        @dragstart=${on.dragstart}
        @dragover=${on.dragover}
        @drop=${on.drop}
        @dragend=${on.dragend}
        @click=${() => {
          open(p);
        }}
      >
        ${src === null ? '' : html`<img src=${src} alt="" draggable="false" />`}
      </button>`;
    })}
  </div>`;
}
