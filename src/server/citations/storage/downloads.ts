// Downloads a Volume. The download fetches every Image, full size and
// thumbnail, into Storage. Then a person can step through the Volume without
// Astia. The files are ordinary cache files, under the cap like any viewed
// Image. The downloads run one Volume at a time, and the other Volumes wait in
// a queue. Each download fetches one Image at a time through the full-size
// queue of the cache. An Image that the Scan viewer asks for in the meantime
// goes first. The queue takes the latest request first, and a download has only
// one waiting request.
//
// This module saves nothing. When the app quits, a download stops, and nothing
// starts again at launch. A new start of a download continues from the files in
// the cache.

import type { DownloadError, DownloadStatus } from '@/common/types';

import { AstiaError, NoImageError } from '../astia/astia';
import type { Astia, ImageRef } from '../astia/astia';
import type { Cache } from './cache';

const GAP_MS = 1000;
const RETRY_MS = 30_000;
const RETRIES = 3;

export interface DownloadOptions {
  // The pause after each Image from Astia.
  gapMs?: number;
  // The wait before the next try of an Image after Astia failed. `retries`
  // gives the number of tries.
  retryMs?: number;
  retries?: number;
}

// Waits for `ms`, unless `signal` aborts first.
async function pause(ms: number, signal: AbortSignal) {
  if (signal.aborted) return;
  const waited = Promise.withResolvers<undefined>();
  const timer = setTimeout(() => {
    waited.resolve(undefined);
  }, ms);
  function stop() {
    clearTimeout(timer);
    waited.resolve(undefined);
  }
  signal.addEventListener('abort', stop, { once: true });
  await waited.promise;
  signal.removeEventListener('abort', stop);
}

// True when the download is stopped now. The check reads the signal again,
// because it can change.
function stopped(signal: AbortSignal) {
  return signal.aborted;
}

// An error for a download that an Astia answer stopped.
class Stopped extends Error {
  override name = 'Stopped';
  constructor(readonly why: DownloadError) {
    super(why);
  }
}

// The reason for a stopped download, from the thrown error. The reason is an
// Astia failure or an Astia answer. Any other error is a bug.
function errorOf(err: unknown): DownloadError {
  if (err instanceof Stopped) return err.why;
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- rethrown as caught
  if (!(err instanceof AstiaError)) throw err;
  return 'unreachable';
}

export function openDownloads(
  { astia, cache }: { astia: Astia; cache: Cache },
  options: DownloadOptions = {}
) {
  const gapMs = options.gapMs ?? GAP_MS;
  const retryMs = options.retryMs ?? RETRY_MS;
  const retries = options.retries ?? RETRIES;
  const queue: string[] = [];
  let running: {
    volumeId: string;
    stop: AbortController;
    settled: Promise<void>;
  } | null = null;
  // The downloads that stopped in this run, with the reason. Null means that a
  // person stopped it.
  const ended = new Map<string, DownloadError | null>();
  let idle = Promise.withResolvers<undefined>();
  idle.resolve(undefined);

  // True when the fresh Astia list no longer has the file of the Image, which
  // means a new scan. Astia sometimes answers with its "no preview" placeholder
  // for a file that it has. Thus the placeholder alone tells nothing.
  async function rescanned(at: ImageRef) {
    const kept = (await astia.volumeImages(at.volumeId))[at.image - 1];
    const now = await astia.peekImages(at.volumeId);
    return kept !== undefined && !now.includes(kept);
  }

  // Fetches the full-size Image. It tries again, up to `retries` times, while
  // Astia fails or gives no image. The result is true when the Image came from
  // Astia.
  async function fetchFull(at: ImageRef, signal: AbortSignal) {
    const fetched = !(await cache.isCached(at));
    for (let attempt = 0; ; attempt += 1) {
      try {
        // eslint-disable-next-line no-await-in-loop -- one try at a time
        await cache.image(at, 'full', signal);
        return fetched;
      } catch (err) {
        if (stopped(signal)) return false;
        // Any error other than an Astia failure stops the download.
        errorOf(err);
        // One look at the Astia list shows a new scan. A wait does not bring
        // back the old file.
        // eslint-disable-next-line no-await-in-loop -- once, on no image
        if (err instanceof NoImageError && (await rescanned(at))) {
          throw new Stopped('rescanned');
        }
        if (attempt >= retries) {
          if (!(err instanceof NoImageError)) throw err;
          throw new Stopped('no-image');
        }
        // eslint-disable-next-line no-await-in-loop -- waiting out Astia
        await pause(retryMs, signal);
      }
    }
  }

  // Fetches the thumbnail of the Image, if Astia gives it. The Scan viewer
  // shows it only while the full Image loads. Thus a missing thumbnail stops
  // nothing.
  async function fetchThumb(at: ImageRef, signal: AbortSignal) {
    try {
      await cache.image(at, 'thumb', signal);
    } catch (err) {
      if (!stopped(signal)) errorOf(err);
    }
  }

  async function download(volumeId: string, signal: AbortSignal) {
    const images = (await astia.volumeImages(volumeId)).length;
    for (let image = 1; image <= images && !signal.aborted; image += 1) {
      const at = { volumeId, image };
      // eslint-disable-next-line no-await-in-loop -- one Image at a time
      const full = await fetchFull(at, signal);
      // If the download stopped during the full Image, the thumbnail can also
      // wait.
      if (stopped(signal)) break;
      // eslint-disable-next-line no-await-in-loop -- its thumbnail beside it
      await fetchThumb(at, signal);
      // eslint-disable-next-line no-await-in-loop -- paced, only past the cache
      if (full) await pause(gapMs, signal);
    }
  }

  function pump() {
    if (running !== null) return;
    const volumeId = queue.shift();
    if (volumeId === undefined) {
      idle.resolve(undefined);
      return;
    }
    const stop = new AbortController();
    const settled = Promise.withResolvers<undefined>();
    running = { volumeId, stop, settled: settled.promise };
    void download(volumeId, stop.signal)
      .then(() => {
        if (stop.signal.aborted) ended.set(volumeId, null);
      })
      .catch((err: unknown) => {
        ended.set(volumeId, errorOf(err));
      })
      .finally(() => {
        running = null;
        settled.resolve(undefined);
        pump();
      });
  }

  function unqueue(volumeId: string) {
    const at = queue.indexOf(volumeId);
    if (at !== -1) {
      queue.splice(at, 1);
      ended.set(volumeId, null);
    }
    if (running?.volumeId === volumeId) running.stop.abort();
  }

  function stateOf(volumeId: string): DownloadStatus | null {
    if (running?.volumeId === volumeId) {
      return { volumeId, state: 'downloading', error: null };
    }
    if (queue.includes(volumeId)) {
      return { volumeId, state: 'queued', error: null };
    }
    const error = ended.get(volumeId);
    return error === undefined ? null : { volumeId, state: 'stopped', error };
  }

  return {
    // Downloads the Volume, or continues from the first Image that is not on
    // disk. A download in the queue or in progress stays as it is.
    start(volumeId: string) {
      if (running?.volumeId === volumeId || queue.includes(volumeId)) return;
      ended.delete(volumeId);
      if (running === null && queue.length === 0) {
        idle = Promise.withResolvers();
      }
      queue.push(volumeId);
      pump();
    },

    // Stops the download of the Volume. The fetched files stay in the cache.
    stop(volumeId: string) {
      unqueue(volumeId);
    },

    // Stops the download of the Volume. After the stop, the module forgets it.
    // Nothing more of it is written, and the list does not show it as stopped.
    async drop(volumeId: string) {
      const was = running?.volumeId === volumeId ? running.settled : null;
      unqueue(volumeId);
      await was;
      ended.delete(volumeId);
    },

    // The download of the Volume in this run. The result is null for no
    // download, or for a finished download.
    of: stateOf,

    // Every unfinished download in this run. The download in progress comes
    // first. Then the queue, in the order of the requests. Then the stopped
    // downloads.
    list() {
      const ids = [
        ...(running === null ? [] : [running.volumeId]),
        ...queue,
        ...ended.keys()
      ];
      return ids.map((id) => stateOf(id)!);
    },

    // Settles when no download is in the queue or in progress.
    idle: () => idle.promise
  };
}

export type Downloads = ReturnType<typeof openDownloads>;
