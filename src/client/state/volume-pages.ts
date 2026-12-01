import { computed, signal } from '@lit-labs/signals';

import type { DatasetApi } from '@/client/dataset-api';
import { isLocked, pageCounts } from '@/common/page-numbering';
import type { ImagePages, PageNumbering, VolumePages } from '@/common/types';

import { Latest } from './latest';
import type { Readable } from './selected';

// The pages the shown Volume's Page pins put on its Images (ADR-0032), for the
// Scan viewer to tell those of the Image shown, and what's known of its
// numbering: loaded with the Volume's citations, as a Conversion, a Match or a
// page survey changes both. One set here by hand moves the estimates counted
// from it, so `reload` loads them anew. Page pins are the install's, for every
// dataset.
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
    // Those on the Image shown, read there or counted from the pins around
    // it, or as its book is numbered without any; null until known.
    here: here as Readable<ImagePages | null>,
    // The pages on the Image shown where they are sure, for an Entry to
    // start from; none where they are only counted or read by vision.
    sure: sure as Readable<number[]>,
    // Whether any Image has its pages read or set, so locating the
    // Volume's estimates needs no survey first.
    numbered: numbered as Readable<boolean>,
    // How many Images have their pages read or set.
    pinned: pinned as Readable<number>,
    // How many Images have pages set by hand, which a page survey takes
    // away.
    byHand: byHand as Readable<number>,
    // Whether the Volume's page numbers are marked checked or as none:
    // then they're locked, and nothing here changes them.
    locked: locked as Readable<boolean>,
    async load(volumeId: string) {
      const volume = shown.volume.get()?.label ?? '';
      const got = await req.run(
        async (signal) => await api.volumePages({ volumeId, volume }, signal)
      );
      if (got !== undefined) pages.set(got);
    },
    // Sets the pages of the Image shown by hand, a spread's two or one, or
    // with null takes them away; throws ApiError if it's refused.
    setHere: async (set: number[] | null) => {
      const v = shown.volume.get();
      if (v === null) return;
      const at = { volumeId: v.id, volume: v.label, image: image.get() };
      req.stop();
      pages.set(await api.setImagePage({ ...at, pages: set }));
      await reload(v.id);
    },
    // Takes every page read or set in the Volume away, its pages then
    // counted as its book is numbered; throws ApiError if it's refused.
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

// The pages on an Image where they are sure: the Volume's page numbers
// are marked checked, or a person set the Image's pages by hand. Pages
// counted from the pins around the Image, or read by vision, may be
// wrong, so they give none.
export function surePages(
  here: ImagePages | null,
  numbering: PageNumbering | null
) {
  if (here === null) return [];
  return numbering === 'checked' || here.by === 'hand' ? here.pages : [];
}

export type ShownPages = ReturnType<typeof volumePagesOf>;
