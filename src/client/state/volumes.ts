import { signal } from '@lit-labs/signals';

import { ApiError } from '@/client/dataset-api';
import type { DatasetApi } from '@/client/dataset-api';
import type { AppApi } from '@/client/dataset-api/app';
import type { ClaudeModel } from '@/common/assistant-choices';
import type {
  DownloadStatus,
  PageMark,
  VolumesRow,
  VolumesView
} from '@/common/types';

import type { PageWork } from './page-work';
import type { Readable } from './selected';

// How often the Volumes are asked for again while one downloads. The first
// ask comes soon, so that a short download is seen done at once. After
// that, each wait is twice the last, up to POLL_MS.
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
// the open tab asks for the Volumes again until none is.
export function downloading(rows: Array<{ download: DownloadStatus | null }>) {
  return rows.some(
    (v) => v.download?.state === 'queued' || v.download?.state === 'downloading'
  );
}

// The state of the Volumes view for one dataset. It lives as long as the
// dataset is open. The tab itself is made anew each time it opens, so it
// shows the last view at once, and the This tree / All trees choice stays
// as it was left.
export interface Volumes {
  // The last view the app gave. It is null until the first one arrives.
  // It is 'failed' when none could be had. A later ask that fails keeps
  // the view that was shown.
  view: Readable<VolumesView | 'failed' | null>;
  // Whether only the Book list's Volumes are shown.
  treeOnly: Readable<boolean>;
  setTreeOnly: (treeOnly: boolean) => void;
  // Whether an action is running. Only one runs at a time.
  busy: Readable<boolean>;
  // Why the last action was refused, in the app's words.
  refused: Readable<string | null>;
  // What offloading each Volume would free, by its id. It is null while
  // it is being asked, and when it can't be known. Each new view forgets
  // what was asked.
  frees: Readable<Map<string, number | null>>;
  // Asks for the view ahead, as the dataset opens. It keeps a view that is
  // already there, and a failure shows nothing.
  preload: () => Promise<void>;
  // Asks for the view again, as after the Book list changed.
  load: () => Promise<void>;
  // The tab opened. The view is asked for, and asked for again while a
  // Volume downloads.
  open: () => Promise<void>;
  // The tab closed. The asking stops, and the last refusal is forgotten.
  close: () => void;
  startDownload: (volumeId: string) => Promise<void>;
  stopDownload: (volumeId: string) => Promise<void>;
  offload: (volumeId: string) => Promise<void>;
  // Takes all of the Volume off the disk and out of the offload folder.
  remove: (volumeId: string) => Promise<void>;
  // Takes the Volume off the Book list.
  unlist: (volumeId: string) => Promise<void>;
  // Asks what offloading the Volume would free, once for each view.
  askFrees: (volumeId: string) => Promise<void>;
  // How many of the Volume's Images have pages set by hand, and how many
  // have pages read or set at all.
  pageCounts: (book: VolumesRow) => Promise<{ byHand: number; pinned: number }>;
  // The page numbers' menu: marks them, surveys them, or clears them.
  markPages: (book: VolumesRow, as: PageMark | null) => Promise<void>;
  surveyPages: (book: VolumesRow, model: ClaudeModel) => Promise<void>;
  clearPages: (book: VolumesRow) => Promise<void>;
}

export interface VolumesDeps {
  api: Pick<DatasetApi, 'volumesView' | 'unlistBook'>;
  app: Pick<
    AppApi,
    | 'startDownload'
    | 'stopDownload'
    | 'offload'
    | 'removeVolume'
    | 'offloadFrees'
  >;
  pages: PageWork;
  wait?: Wait;
}

export function openVolumes({
  api,
  app,
  pages,
  wait = realWait
}: VolumesDeps): Volumes {
  const view = signal<VolumesView | 'failed' | null>(null);
  const treeOnly = signal(true);
  const busy = signal(false);
  const refused = signal<string | null>(null);
  const frees = signal(new Map<string, number | null>());
  let shown = false;
  let cancel: (() => void) | null = null;
  let pollMs = POLL_FIRST_MS;
  // Only the latest ask's answer is shown. An earlier one that comes back
  // later is dropped.
  let latest = 0;

  function stopPolling() {
    cancel?.();
    cancel = null;
  }

  // Asks for the view. While a Volume downloads and the tab is open, the
  // view is asked for again. Each wait is longer, up to POLL_MS.
  async function ask(polled = false) {
    stopPolling();
    if (!polled) pollMs = POLL_FIRST_MS;
    latest += 1;
    const mine = latest;
    const got = await api.volumesView().catch(() => null);
    if (mine !== latest) return;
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

  // Runs the work unless another is running. Then the view is asked for
  // again, whether the work was done or refused. A refusal that comes
  // after the tab closed isn't kept.
  async function run(work: () => Promise<unknown>) {
    if (!busy.get()) {
      busy.set(true);
      refused.set(null);
      try {
        await work();
      } catch (err) {
        if (!(err instanceof ApiError)) throw err;
        if (shown) refused.set(err.message);
      } finally {
        busy.set(false);
      }
    }
    await ask();
  }

  async function preload() {
    if (view.get() !== null) return;
    const got = await api.volumesView().catch(() => null);
    if (got !== null && view.get() === null) view.set(got);
  }

  async function askFrees(volumeId: string) {
    if (frees.get().has(volumeId)) return;
    frees.set(new Map(frees.get()).set(volumeId, null));
    const freed = await app.offloadFrees({ volumeId }).catch(() => null);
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
    preload,
    load: async () => {
      await ask();
    },
    async open() {
      shown = true;
      // A failure from an earlier opening isn't shown again.
      if (view.get() === 'failed') view.set(null);
      await ask();
    },
    close() {
      shown = false;
      stopPolling();
      refused.set(null);
    },
    startDownload: async (id) => {
      await run(async () => {
        await app.startDownload({ volumeId: id });
      });
    },
    stopDownload: async (id) => {
      await run(async () => {
        await app.stopDownload({ volumeId: id });
      });
    },
    offload: async (id) => {
      await run(async () => {
        await app.offload({ volumeId: id });
      });
    },
    remove: async (id) => {
      await run(async () => {
        await app.removeVolume({ volumeId: id });
      });
    },
    unlist: async (id) => {
      await run(async () => {
        await api.unlistBook({ volumeId: id });
      });
    },
    askFrees,
    pageCounts: async (book) => await pages.counts(book),
    markPages: async (book, as) => {
      await run(async () => {
        await pages.mark(book, as);
      });
    },
    surveyPages: async (book, model) => {
      await run(async () => {
        await pages.survey(book, model);
      });
    },
    clearPages: async (book) => {
      await run(async () => {
        await pages.clear(book);
      });
    }
  };
}
