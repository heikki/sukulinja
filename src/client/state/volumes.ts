import { signal } from '@lit-labs/signals';

import { ApiError } from '@/client/dataset-api';
import type { DatasetApi } from '@/client/dataset-api';
import type { AppApi } from '@/client/dataset-api/app';
import type { DownloadStatus, VolumesView } from '@/common/types';

import type { Readable } from './selected';

// How often the Volumes are asked for again while one downloads. The first
// ask comes soon, so a short download is seen done at once. Then they are
// asked less often.
export const POLL_FIRST_MS = 250;
export const POLL_MS = 2000;

// Runs `then` after `ms`. The function it returns cancels it.
export type Wait = (ms: number, then: () => void) => () => void;

function realWait(ms: number, then: () => void) {
  const timer = setTimeout(then, ms);
  return () => {
    clearTimeout(timer);
  };
}

// Whether any of the Volumes is downloading or waiting to. While one is,
// the Volumes are asked for again until none is.
export function downloading(rows: Array<{ download: DownloadStatus | null }>) {
  return rows.some(
    (v) => v.download?.state === 'queued' || v.download?.state === 'downloading'
  );
}

// The Volumes tab's state for one dataset. It lives as long as the dataset
// is open, while the tab itself is made anew each time it opens. So the
// tab shows the last view at once, and the This tree / All trees choice
// stays as it was left.
export interface Volumes {
  // The last view the app gave. It is null until the first one arrives,
  // and 'failed' when none could be had. A later ask that fails keeps the
  // view that was shown.
  view: Readable<VolumesView | 'failed' | null>;
  // Whether only the Book list's Volumes are shown.
  treeOnly: Readable<boolean>;
  setTreeOnly: (treeOnly: boolean) => void;
  // Whether an action is running. Only one runs at a time.
  busy: Readable<boolean>;
  // Why the last action was refused, in the app's words.
  refused: Readable<string | null>;
  // What offloading each Volume would free, by its id. It is null while
  // being asked, and when that can't be known. It is asked again with each
  // new view.
  frees: Readable<Map<string, number | null>>;
  // Asks for the view once, as the dataset opens.
  load: () => Promise<void>;
  // The tab opened. The view is asked for, and asked for again while a
  // Volume downloads.
  open: () => Promise<void>;
  // The tab closed. Asking stops, and the last refusal is forgotten.
  close: () => void;
  // Runs the work unless another is running. Then the view is asked for
  // again, whether the work was done or refused.
  run: (work: () => Promise<unknown>) => Promise<void>;
  startDownload: (volumeId: string) => Promise<void>;
  stopDownload: (volumeId: string) => Promise<void>;
  offload: (volumeId: string) => Promise<void>;
  // Takes all of the Volume off the disk and out of the offload folder.
  remove: (volumeId: string) => Promise<void>;
  // Takes the Volume off the Book list.
  unlist: (volumeId: string) => Promise<void>;
  // Asks what offloading the Volume would free, once for each view.
  askFrees: (volumeId: string) => Promise<void>;
}

export function openVolumes(
  api: Pick<DatasetApi, 'volumesView' | 'unlistBook'>,
  app: Pick<
    AppApi,
    | 'startDownload'
    | 'stopDownload'
    | 'offload'
    | 'removeVolume'
    | 'offloadFrees'
  >,
  { wait = realWait }: { wait?: Wait } = {}
): Volumes {
  const view = signal<VolumesView | 'failed' | null>(null);
  const treeOnly = signal(true);
  const busy = signal(false);
  const refused = signal<string | null>(null);
  const frees = signal(new Map<string, number | null>());
  let shown = false;
  let cancel: (() => void) | null = null;
  let pollMs = POLL_FIRST_MS;

  function stopPolling() {
    cancel?.();
    cancel = null;
  }

  // Asks for the view. While a Volume downloads and the tab is open, it is
  // asked for again, a little later each time up to POLL_MS.
  async function ask(polled = false) {
    stopPolling();
    if (!polled) pollMs = POLL_FIRST_MS;
    const got = await api.volumesView().catch(() => null);
    if (got === null) {
      if (view.get() === null) view.set('failed');
    } else {
      view.set(got);
    }
    frees.set(new Map());
    if (got === null || !downloading(got.rows) || !shown) return;
    const ms = pollMs;
    pollMs = Math.min(ms * 2, POLL_MS);
    cancel = wait(ms, () => {
      void ask(true);
    });
  }

  async function run(work: () => Promise<unknown>) {
    if (busy.get()) {
      await ask();
      return;
    }
    busy.set(true);
    refused.set(null);
    try {
      await work();
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      refused.set(err.message);
    } finally {
      busy.set(false);
    }
    await ask();
  }

  async function askFrees(volumeId: string) {
    if (frees.get().has(volumeId)) return;
    frees.set(new Map(frees.get()).set(volumeId, null));
    const freed = await app.offloadFrees(volumeId).catch(() => null);
    frees.set(new Map(frees.get()).set(volumeId, freed));
  }

  return {
    view,
    treeOnly,
    setTreeOnly(only) {
      treeOnly.set(only);
    },
    busy,
    refused,
    frees,
    load: async () => {
      await ask();
    },
    async open() {
      shown = true;
      await ask();
    },
    close() {
      shown = false;
      stopPolling();
      refused.set(null);
    },
    run,
    startDownload: async (volumeId) => {
      await run(async () => {
        await app.startDownload(volumeId);
      });
    },
    stopDownload: async (volumeId) => {
      await run(async () => {
        await app.stopDownload(volumeId);
      });
    },
    offload: async (volumeId) => {
      await run(async () => {
        await app.offload(volumeId);
      });
    },
    remove: async (volumeId) => {
      await run(async () => {
        await app.removeVolume(volumeId);
      });
    },
    unlist: async (volumeId) => {
      await run(async () => {
        await api.unlistBook(volumeId);
      });
    },
    askFrees
  };
}
