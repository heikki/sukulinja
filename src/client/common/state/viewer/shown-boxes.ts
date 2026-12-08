import { computed } from '@lit-labs/signals';

import type { Readable } from '@/client/common/state/store';

import type { PendingChange } from './entry/form';
import { boxOn, imageOf } from './places';
import type { LinkOpen } from './source-open';

interface Shown {
  volume: Readable<{ id: string } | null>;
  image: Readable<number>;
  source: Readable<LinkOpen | null>;
  pending: Readable<PendingChange | null>;
}

// The places of the entry Box and of the Link, as the shown Image sees them.
//
// - `boxHere` is the entry Box on the shown Image: the pending Box, else the
//   Box of the Link.
// - `boxPending` is true when the pending Box is on the shown Image.
// - `boxAway` is the Image of the pending Box when another Image shows.
// - `away` is true when the view is away from the Image of the Link.
export function shownBoxes({ volume, image, source, pending }: Shown) {
  const boxHere = computed(() => {
    const shown = volume.get();
    if (shown === null) return null;
    const on = { volumeId: shown.id, image: image.get() };
    const change = pending.get();
    if (change !== null) return boxOn(change, on);
    const link = source.get()?.link;
    return link?.precision === 'entry' ? boxOn(link, on) : null;
  });
  const boxPending = computed(
    () => boxHere.get() !== null && pending.get() !== null
  );
  const boxAway = computed(() => {
    const at = pending.get()?.image ?? null;
    return at === image.get() ? null : at;
  });
  const away = computed(() => {
    const link = source.get()?.link ?? null;
    if (link === null) return false;
    const at = imageOf(link);
    return (
      volume.get()?.id !== link.volumeId || (at !== null && image.get() !== at)
    );
  });
  return { boxHere, boxPending, boxAway, away };
}
