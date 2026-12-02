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

// The interval of new requests for the Volumes while one downloads. The first
// request comes soon, so a short download shows as done immediately. After
// that, each wait is two times the last, up to POLL_MS.
export const POLL_FIRST_MS = 250;
export const POLL_MS = 2000;

// Runs `then` after `ms`. The returned function cancels it.
export type Wait = (ms: number, then: () => void) => () => void;

function realWait(ms: number, then: () => void) {
  const timer = setTimeout(then, ms);
  return () => {
    clearTimeout(timer);
  };
}

// True when a Volume downloads or waits for its download. While this is true,
// the open tab asks for the Volumes again.
export function downloading(rows: Array<{ download: DownloadStatus | null }>) {
  return rows.some(
    (v) => v.download?.state === 'queued' || v.download?.state === 'downloading'
  );
}

// The state of the Volumes view for one dataset. It lives while the dataset is
// open. The app makes the tab again at each open. So the tab shows the last
// view immediately, and the This tree / All trees choice stays.
export interface Volumes {
  // The last view from the app. It is null until the first view comes. It is
  // 'failed' when no view came. A later failed request keeps the shown view.
  view: Readable<VolumesView | 'failed' | null>;
  // True when only the Volumes of the Book list show.
  treeOnly: Readable<boolean>;
  setTreeOnly: (treeOnly: boolean) => void;
  // True while an action runs. Only one runs at a time.
  busy: Readable<boolean>;
  // The reason for the refusal of the last action, in the words of the app.
  refused: Readable<string | null>;
  // The space that an offload of each Volume would free, by its id. It is null
  // during the request, and when it cannot be known. Each new view forgets the
  // old answers.
  frees: Readable<Map<string, number | null>>;
  // Asks for the view early, when the dataset opens. It keeps an existing view,
  // and a failure shows nothing.
  preload: () => Promise<void>;
  // Asks for the view again, as after a change of the Book list.
  load: () => Promise<void>;
  // Gets a call when the tab opens. The state asks for the view, and asks again
  // while a Volume downloads.
  open: () => Promise<void>;
  // Gets a call when the tab closes. The requests stop, and the state forgets
  // the last refusal.
  close: () => void;
  startDownload: (volumeId: string) => Promise<void>;
  stopDownload: (volumeId: string) => Promise<void>;
  offload: (volumeId: string) => Promise<void>;
  // Removes all of the Volume from the disk and from the offload folder.
  remove: (volumeId: string) => Promise<void>;
  // Removes the Volume from the Book list.
  unlist: (volumeId: string) => Promise<void>;
  // Asks for the space that an offload of the Volume would free, one time for
  // each view.
  askFrees: (volumeId: string) => Promise<void>;
  // The number of Images of the Volume with pages set by hand, and with pages
  // read or set.
  pageCounts: (book: VolumesRow) => Promise<{ byHand: number; pinned: number }>;
  // The page numbers menu: it marks, surveys or clears them.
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
  // Only the answer of the latest request shows. The state drops a later answer
  // of an earlier request.
  let latest = 0;

  function stopPolling() {
    cancel?.();
    cancel = null;
  }

  // Asks for the view. While a Volume downloads and the tab is open, the state
  // asks again. Each wait is longer, up to POLL_MS.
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

  // Runs the work unless another work runs. Then the state asks for the view
  // again, after success or refusal. The state does not keep a refusal that
  // comes after the tab closed.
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
      // A failure from an earlier open does not show again.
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
