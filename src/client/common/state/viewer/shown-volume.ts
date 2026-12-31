import { computed, signal } from '@lit-labs/signals';

import type { DatasetApi } from '@/client/common/data/dataset-api';
import { Latest } from '@/client/common/state/store';
import type { Readable } from '@/client/common/state/store';
import { fileIdOf } from '@/shared/image-address';
import type { VolumeCitation } from '@/shared/types';

import { atSshyOf } from './at-sshy';
import { volumePagesOf } from './entry/volume-pages';
import { filmingOf } from './filming';
import { clampImage } from './places';

export interface VolumeShown {
  id: string;
  label: string;
}

// The Volume that the Scan viewer shows, with all the data that comes with it:
// its Images, its archive, the citations in it, its pages, its filming and its
// place at SSHY. A
// show of another Volume or a clear resets all of them together. `loaded` gets
// a call after each read of the citations.
export function shownVolumeOf(api: DatasetApi, loaded: () => void) {
  const volume = signal<VolumeShown | null>(null);
  const image = signal(1);
  // It is null until it comes, and after a failure.
  const count = signal<number | null>(null);
  let files: string[] = [];
  const citations = signal<VolumeCitation[] | null | 'failed'>(null);
  // The citations as a list. It is empty until they come, and after a failure.
  const rows = computed(() => {
    const got = citations.get();
    return Array.isArray(got) ? got : [];
  });
  // It is null until it is known, and after a failure.
  const archive = signal<string | null>(null);
  const pages = volumePagesOf(api, { volume, image }, reload);
  const filming = filmingOf(api, () => volume.get()?.id);
  const sshy = atSshyOf(api, () => volume.get()?.id);
  const volumeReq = new Latest();
  const citationsReq = new Latest();

  // The result is null for an Image that is not in the list.
  function fileIdAt(n: number) {
    const url = files[n - 1];
    return url === undefined ? null : fileIdOf(url);
  }

  function setFiles(urls: string[]) {
    files = urls;
    count.set(urls.length);
    image.set(clampImage(image.get(), urls.length));
  }

  // The Astia data of the Volume: its Images and its archive, in one request.
  // So the viewer names the Volume when it shows it. Until they come, the old
  // archive name stays, so the title does not flicker at each change of Volume.
  async function loadVolume(volumeId: string) {
    const got = await volumeReq.run(
      async (signal) => await api.volume({ volumeId }, signal)
    );
    if (got === undefined) return;
    archive.set(got?.archive ?? null);
    if (got === null) return;
    setFiles(got.images);
    if (got.sshy) void sshy.found(volumeId);
  }

  async function reload(volumeId: string) {
    const [got] = await Promise.all([
      citationsReq.run(
        async (signal) => await api.volumeCitations({ volumeId }, signal)
      ),
      pages.load(volumeId)
    ]);
    if (got !== undefined) citations.set(got ?? 'failed');
    loaded();
  }

  // Shows another Volume at Image `at`, or at its first Image.
  function show(id: string, label: string, at: number | null) {
    filming.forget();
    sshy.forget();
    volume.set({ id, label });
    image.set(clampImage(at ?? 1, null));
    count.set(null);
    files = [];
    citations.set(null);
    pages.clear();
    void loadVolume(id);
    void reload(id);
    void filming.ask(id);
  }

  function clear() {
    filming.forget();
    sshy.forget();
    volumeReq.stop();
    citationsReq.stop();
    pages.clear();
    archive.set(null);
    volume.set(null);
    image.set(1);
    count.set(null);
    files = [];
    citations.set(null);
  }

  function showImage(n: number) {
    image.set(clampImage(n, count.get()));
    sshy.clearProblem();
  }

  return {
    volume: volume as Readable<VolumeShown | null>,
    image: image as Readable<number>,
    count: count as Readable<number | null>,
    citations: citations as Readable<VolumeCitation[] | null | 'failed'>,
    rows: rows as Readable<VolumeCitation[]>,
    archive: archive as Readable<string | null>,
    pages,
    filming,
    sshy,
    show,
    clear,
    showImage,
    // Reads the citations and the pages of the Volume again.
    reload,
    // Reads the citations and the pages of the shown Volume again.
    async reloadShown() {
      const shown = volume.get();
      if (shown !== null) await reload(shown.id);
    },
    // The Volume has a new filming with these Images.
    switched: setFiles,
    // The address of the page of the shown Image, or null until it comes.
    addressHere: () => files[image.get() - 1] ?? null,
    fileIdAt,
    fileIdHere: () => fileIdAt(image.get())
  };
}

export type ShownVolume = ReturnType<typeof shownVolumeOf>;
