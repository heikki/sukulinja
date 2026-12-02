import { computed, signal } from '@lit-labs/signals';

import type { DatasetApi } from '@/client/dataset-api';
import { isLocked, pageCounts } from '@/common/page-numbering';
import type { ImagePages, PageNumbering, VolumePages } from '@/common/types';

import { Latest } from './latest';
import type { Readable } from './selected';

// The pages that the Page pins of the shown Volume put on its Images
// (ADR-0032), so the Scan viewer can show the pages of the shown Image. It also
// has the known data of the numbering. The state loads both with the citations
// of the Volume, because a Conversion, a Match or a page survey changes both. A
// page set here by hand moves the estimates that count from it, so `reload`
// loads them again. Page pins belong to the install, for every dataset.
export function volumePagesOf(
  api: Pick<DatasetApi, 'volumePages' | 'setImagePage' | 'clearVolumePages'>,
  shown: {
    volume: Readable<{ id: string; label: string } | null>;
    image: Readable<number>;
  },
  reload: (volumeId: string) => Promise<void>
) {
  const { image } = shown;
  const pages = signal<VolumePages | null>(null);
  const req = new Latest();
  const here = computed(
    () => pages.get()?.images.find((p) => p.image === image.get()) ?? null
  );
  const sure = computed(() =>
    surePages(here.get(), pages.get()?.numbering ?? null)
  );
  const counts = computed(() => pageCounts(pages.get()?.images ?? []));
  const pinned = computed(() => counts.get().pinned);
  const byHand = computed(() => counts.get().byHand);
  const numbered = computed(() => pinned.get() > 0);
  const locked = computed(() => {
    const numbering = pages.get()?.numbering;
    return numbering !== undefined && isLocked(numbering);
  });

  return {
    // The pages on the shown Image: read there, counted from the pins around
    // it, or from the book numbering when there are no pins. It is null until
    // known.
    here: here as Readable<ImagePages | null>,
    // The sure pages on the shown Image, for the start of an Entry. It is empty
    // when the pages are only counted or read by vision.
    sure: sure as Readable<number[]>,
    // True when an Image has read or set pages. Then a locate of the estimates
    // of the Volume needs no survey first.
    numbered: numbered as Readable<boolean>,
    // The number of Images with read or set pages.
    pinned: pinned as Readable<number>,
    // The number of Images with pages set by hand. A page survey removes them.
    byHand: byHand as Readable<number>,
    // True when the page numbers of the Volume are marked as checked or as
    // none. Then they are locked, and nothing here changes them.
    locked: locked as Readable<boolean>,
    async load(volumeId: string) {
      const volume = shown.volume.get()?.label ?? '';
      const got = await req.run(
        async (signal) => await api.volumePages({ volumeId, volume }, signal)
      );
      if (got !== undefined) pages.set(got);
    },
    // Sets the pages of the shown Image by hand: the two pages of a spread or
    // one page. Null removes them. It throws ApiError for a refusal.
    setHere: async (set: number[] | null) => {
      const v = shown.volume.get();
      if (v === null) return;
      const at = { volumeId: v.id, volume: v.label, image: image.get() };
      req.stop();
      pages.set(await api.setImagePage({ ...at, pages: set }));
      await reload(v.id);
    },
    // Removes every read or set page in the Volume. Then its pages count from
    // the book numbering. It throws ApiError for a refusal.
    clearVolume: async () => {
      const v = shown.volume.get();
      if (v === null) return;
      req.stop();
      pages.set(
        await api.clearVolumePages({ volumeId: v.id, volume: v.label })
      );
      await reload(v.id);
    },
    clear() {
      req.stop();
      pages.set(null);
    }
  };
}

// The sure pages on an Image. They are sure when the page numbers of the Volume
// are marked as checked, or when a person set the pages of the Image by hand.
// Pages that are counted from the pins around the Image, or read by vision, can
// be wrong, so they give none.
export function surePages(
  here: ImagePages | null,
  numbering: PageNumbering | null
) {
  if (here === null) return [];
  return numbering === 'checked' || here.by === 'hand' ? here.pages : [];
}

export type ShownPages = ReturnType<typeof volumePagesOf>;
