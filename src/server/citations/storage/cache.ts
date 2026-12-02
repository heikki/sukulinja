// The cache of Storage. It keeps Astia Images on disk for the Scan viewer and
// Vision Match. The cache fetches full-size Images one at a time, and the
// latest request goes first. Thumbnails are a few KB each, and the cache
// fetches them at once. Thus a thumbnail never waits behind a full Image. The
// install sets the cap of the cache. The data folder keeps the cap, not a
// cookie of a viewer. When the cache is full, it removes the least recently
// viewed Images first. A folder with the id of the Volume holds its full-size
// Images and thumbnails.
//
// Astia can scan a Volume again. Then every Image gets a new file id, and the
// old ids stop to work. A switch to the new filming asks again for the list of
// the Volume and removes the cached Images of the old filming. The cache never
// switches by itself. The Scan viewer asks first (see pins/rescans.ts).
//
// An Offloaded Volume keeps only its cited full-size Images. The offload
// fetches them first and lists them in `offloaded.json` in the folder of the
// Volume. The cache never prunes them. It fetches nothing of the Volume from
// Astia until a person brings it back.

import {
  mkdir,
  readdir,
  rename,
  rm,
  rmdir,
  stat,
  statfs,
  utimes
} from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import type { StorageStatus, VolumeOnDisk } from '@/common/types';

import { NoImageError } from '../astia/astia';
import type { Astia, ImageRef, ImageSize } from '../astia/astia';
import { jpegSize } from '../astia/jpeg';
import { openCacheRoom } from './cache-room';
import { openFolder } from './folder';
import { readSettings, saveSetting } from './install-settings';

const GB = 1024 ** 3;
// Every possible cap of the cache. The app offers the caps that fit the disk
// (`capChoices`).
export const CAPS = [5, 10, 20, 40, 80, 160, 320, 640].map((n) => n * GB);
// The maximum number of offered caps. The app offers the largest caps that fit.
const OFFERED = 5;
const DEFAULT_CAP_BYTES = 5 * GB;
// The file in the folder of an Offloaded Volume that lists its kept Images.
const OFFLOADED = 'offloaded.json';

// The kept Images of an Offloaded Volume, by number, with their files. It also
// gives the offloaded full-size Images and their bytes.
interface Kept {
  images: number[];
  files: string[];
  away: { images: number; bytes: number };
}

// An error for an Image of an Offloaded Volume that is not on disk.
export class OffloadedError extends Error {
  override name = 'OffloadedError';
}

// ---------------------------------------------------------------- the queue

// One fetch of a file. All callers that wait for the file share it. When no
// caller waits for a job, the queue drops the job before it starts.
interface Job {
  fileId: string;
  run: () => Promise<void>;
  started: boolean;
  waiters: number;
  done: PromiseWithResolvers<void>;
}

// The queue of full-size fetches, one at a time. The latest waiting job goes
// first. When a person steps through a Volume, the Image on screen is
// necessary, not the Images before it.
function openQueue() {
  const queued: Job[] = [];
  const jobs = new Map<string, Job>();
  let busy = false;

  function pump() {
    if (busy) return;
    const job = queued.pop();
    if (job === undefined) return;
    busy = true;
    job.started = true;
    void job
      .run()
      .then(job.done.resolve)
      .catch(job.done.reject)
      .finally(() => {
        jobs.delete(job.fileId);
        busy = false;
        pump();
      });
  }

  function unqueue(job: Job) {
    queued.splice(queued.indexOf(job), 1);
  }

  return async function inQueue(
    fileId: string,
    run: () => Promise<void>,
    signal: AbortSignal
  ) {
    signal.throwIfAborted();
    let job = jobs.get(fileId);
    if (job === undefined) {
      job = {
        fileId,
        run,
        started: false,
        waiters: 0,
        done: Promise.withResolvers()
      };
      // All callers can be gone at the time of the failure.
      job.done.promise.catch(() => undefined);
      jobs.set(fileId, job);
    } else if (!job.started) {
      unqueue(job);
    }
    if (!job.started) queued.push(job);
    job.waiters += 1;
    const mine = job;
    const left = Promise.withResolvers<never>();
    function leave() {
      mine.waiters -= 1;
      if (mine.waiters === 0 && !mine.started) {
        unqueue(mine);
        jobs.delete(mine.fileId);
      }
      left.reject(signal.reason);
    }
    signal.addEventListener('abort', leave, { once: true });
    pump();
    try {
      await Promise.race([mine.done.promise, left.promise]);
    } finally {
      signal.removeEventListener('abort', leave);
    }
  };
}

// ---------------------------------------------------------------- the files

// Sets the modification time of a file to now. The modification time is the
// time of the last view.
async function touch(path: string) {
  const now = new Date();
  try {
    await utimes(path, now, now);
    return true;
  } catch {
    return false;
  }
}

// The folders of the Volumes. Each folder has the id of its Volume as its name.
async function volumeDirs(dir: string) {
  const names = await readdir(dir).catch(() => []);
  return names.map((name) => join(dir, name));
}

// The cached Images in the folders of their Volumes. There are none before the
// first fetch. The list leaves out an Image that is removed during the listing.
async function cachedFiles(dir: string) {
  const listed = await Promise.all(
    (await volumeDirs(dir)).map(async (volume) => {
      const names = await readdir(volume).catch(() => []);
      return names.map((name) => join(volume, name));
    })
  );
  const files = await Promise.all(
    listed
      .flat()
      .filter((path) => path.endsWith('.jpg'))
      .map(async (path) => {
        const info = await stat(path).catch(() => null);
        return info === null
          ? null
          : { path, size: info.size, viewed: info.mtimeMs };
      })
  );
  return files.filter((f) => f !== null);
}

function totalSize(files: Array<{ size: number }>) {
  return files.reduce((sum, f) => sum + f.size, 0);
}

// ---------------------------------------------------------------- the setting

// The saved cap of the install, if it is one of the choices. The setting keeps
// its old name from the Scan cache. Thus an old saved cap stays valid.
async function savedCap(file: string) {
  const { scanCacheBytes } = await readSettings(file);
  return typeof scanCacheBytes === 'number' && CAPS.includes(scanCacheBytes)
    ? scanCacheBytes
    : DEFAULT_CAP_BYTES;
}

// The offered caps, smallest first. `room` is the size of the cache plus the
// free space on the disk. The caps are the largest caps that fit in `room`.
// When none fits, the list has the smallest cap. The list always has the cap
// that is set.
export function capChoices(room: number, cap: number) {
  const fit = CAPS.filter((c) => c <= room || c === CAPS[0]);
  const offered = fit.slice(-OFFERED);
  return offered.includes(cap)
    ? offered
    : [...offered, cap].toSorted((a, b) => a - b);
}

// The free space in bytes on the disk that holds `path`.
async function diskFree(path: string) {
  const info = await statfs(path).catch(() => null);
  return info === null ? 0 : info.bavail * info.bsize;
}

// ---------------------------------------------------------------- the cache

// Opens the cache of the data folder at `root`. It fetches from `astia`. It
// keeps its Images in `.astia-images/<volumeId>`, and its cap in
// `settings.local.json`. `freeSpace` gives the offered caps. The default is the
// free space of the disk.
export function openCache({
  astia,
  root,
  freeSpace = async () => await diskFree(root)
}: {
  astia: Astia;
  root: string;
  freeSpace?: () => Promise<number>;
}) {
  const dir = join(root, '.astia-images');
  const settingsFile = join(root, 'settings.local.json');
  const folder = openFolder(settingsFile);
  const inQueue = openQueue();
  const cacheRoom = openCacheRoom();
  function pathOf(volumeId: string, fileId: string) {
    return join(dir, volumeId, `${fileId}.jpg`);
  }
  let cap = DEFAULT_CAP_BYTES;
  // The cache reads the saved cap before any prune or report. Thus the default
  // never replaces a larger saved cap.
  const ready = savedCap(settingsFile).then((saved) => {
    cap = saved;
  });

  // Removes the least recently viewed files until the cache fits its cap. The
  // file of the last fetch stays, also when it alone is larger than the cap.
  async function prune(keep: string | null) {
    await ready;
    const measured = cacheRoom.measuring();
    const files = await cachedFiles(dir);
    const kept = await keptPaths();
    let total = totalSize(files);
    const dropped: string[] = [];
    for (const f of files.sort((a, b) => a.viewed - b.viewed)) {
      if (total <= cap) break;
      if (f.path === keep || kept.has(f.path)) continue;
      dropped.push(f.path);
      total -= f.size;
    }
    await Promise.all(dropped.map((path) => rm(path, { force: true })));
    measured(cap - total);
  }

  // The cache does not ask for a file that Astia no longer has. The write of
  // the file makes the folder of the Volume.
  async function download(volumeId: string, fileId: string, path: string) {
    if (await astia.isGone(volumeId, fileId)) {
      throw new NoImageError(`gone with a re-scan: ${fileId}`);
    }
    const bytes = await astia.imageBytes(volumeId, fileId);
    // The cache writes a temporary file and then moves it in. Thus a stopped
    // fetch never shows as cached.
    const part = `${path}.part`;
    await Bun.write(part, bytes);
    await rename(part, path);
    // The cache also copies the file into the Offload folder, in the
    // background. Thus a slow drive never delays the Image.
    void folder.keep(volumeId, basename(path), bytes).catch(() => undefined);
    cacheRoom.wrote(bytes.length);
    if (cacheRoom.outgrown()) await prune(path);
  }

  async function fileAt(at: ImageRef, size: ImageSize) {
    return (await astia.volumeImages(at.volumeId, size))[at.image - 1];
  }

  // The kept Images of an Offloaded Volume, by number, with their files. The
  // result is null for a Volume that is not Offloaded.
  async function keptOf(volumeId: string) {
    const file = Bun.file(join(dir, volumeId, OFFLOADED));
    if (!(await file.exists())) return null;
    const read = (await file.json().catch(() => null)) as Partial<Kept> | null;
    return {
      images: Array.isArray(read?.images) ? read.images : [],
      files: Array.isArray(read?.files) ? read.files : [],
      away: read?.away ?? { images: 0, bytes: 0 }
    };
  }

  // The paths of the kept Images of every Offloaded Volume. The cache never
  // prunes them, because it does not fetch them again.
  async function keptPaths() {
    const kept = await Promise.all(
      (await volumeDirs(dir)).map(async (volume) => {
        const id = basename(volume);
        const files = (await keptOf(id))?.files ?? [];
        return files.map((f) => pathOf(id, f));
      })
    );
    return new Set(kept.flat());
  }

  async function cached(
    at: ImageRef,
    size: ImageSize,
    fileId: string,
    signal: AbortSignal
  ) {
    const path = pathOf(at.volumeId, fileId);
    if (await touch(path)) return path;
    const away = await folder.find(at.volumeId, fileId);
    if (away !== null) return away;
    if ((await keptOf(at.volumeId)) !== null) {
      throw new OffloadedError(`offloaded: ${at.volumeId} ${at.image}`);
    }
    if (size === 'thumb') {
      await download(at.volumeId, fileId, path);
    } else {
      await inQueue(fileId, () => download(at.volumeId, fileId, path), signal);
    }
    return path;
  }

  // The files of the Volume with these ids that are on disk, with their sizes.
  async function onDisk(fileIds: string[], volumeId: string) {
    const found = await Promise.all(
      fileIds.map(async (fileId) => {
        const from = pathOf(volumeId, fileId);
        const info = await stat(from).catch(() => null);
        return info === null ? [] : [{ from, fileId, size: info.size }];
      })
    );
    return found.flat();
  }

  // Fetches an Image that an offload keeps, before the offload.
  async function fetchKept(volumeId: string, image: number) {
    const at = { volumeId, image };
    const fileId = await fileAt(at, 'full');
    if (fileId === undefined) return;
    await cached(at, 'full', fileId, new AbortController().signal);
  }

  // Asks Astia again for the list of the Volume and gives the new list. If
  // another request asked after `gone` was read, the function does not ask
  // again.
  async function listed(volumeId: string) {
    const sizes = await Promise.all([
      astia.volumeImages(volumeId, 'full'),
      astia.volumeImages(volumeId, 'thumb')
    ]);
    return sizes.flat();
  }

  // Asks Astia again for the list of the Volume. It removes the cached Images
  // with file ids that the list no longer has, here and in the Offload folder.
  async function refresh(volumeId: string) {
    const before = await listed(volumeId);
    await astia.refreshImages(volumeId);
    const now = new Set(await listed(volumeId));
    const gone = before.filter((id) => !now.has(id));
    await Promise.all(
      gone.map((id) => rm(pathOf(volumeId, id), { force: true }))
    );
    await folder.drop(
      volumeId,
      gone.map((id) => `${id}.jpg`)
    );
  }

  // The Images of the Volume here and their bytes. The cache reads them again
  // only after the folder changes. Every file arrives by a rename and leaves by
  // a removal, and both change the time of the folder.
  const here = new Map<
    string,
    { mtime: number; files: Set<string>; bytes: number }
  >();
  async function imagesHere(volumeId: string) {
    const at = join(dir, volumeId);
    const mtime = (await stat(at).catch(() => null))?.mtimeMs;
    if (mtime === undefined) {
      here.delete(volumeId);
      return { files: new Set<string>(), bytes: 0 };
    }
    const hit = here.get(volumeId);
    if (hit?.mtime === mtime) return hit;
    const names = await readdir(at).catch(() => []);
    const files = new Set(names.filter((n) => n.endsWith('.jpg')));
    const sizes = await Promise.all(
      [...files].map(
        async (n) => (await stat(join(at, n)).catch(() => null))?.size ?? 0
      )
    );
    const read = { mtime, files, bytes: sizes.reduce((sum, b) => sum + b, 0) };
    here.set(volumeId, read);
    return read;
  }

  // Removes from the Offload folder the files of the Volume that the kept Astia
  // list does not have. These are Images of an old filming and stopped copies.
  // The function removes nothing while the cache has no list.
  async function dropOldFilming(volumeId: string) {
    if ((await astia.cachedImages(volumeId)) === null) return;
    const now = new Set((await listed(volumeId)).map((id) => `${id}.jpg`));
    const names = await folder.names(volumeId);
    await folder.drop(
      volumeId,
      // Only an Image or a copy of an Image. Other files there do not belong to
      // the app.
      names.filter(
        (n) => n.endsWith('.part') || (n.endsWith('.jpg') && !now.has(n))
      )
    );
  }

  return {
    // The cached file of an Image of a Volume, numbered from 1. The cache
    // fetches it if necessary. The result is null when the Volume has no such
    // Image. The function throws when Astia fails, or when `signal` aborts
    // first.
    async image(at: ImageRef, size: ImageSize, signal: AbortSignal) {
      const fileId = await fileAt(at, size);
      if (fileId === undefined) return null;
      return await cached(at, size, fileId, signal);
    },

    refresh,

    // True when the full-size Image of a Volume is on disk already. A bulk job
    // paces only the fetches that go to Astia.
    async isCached(at: ImageRef) {
      const fileId = (await astia.volumeImages(at.volumeId))[at.image - 1];
      if (fileId === undefined) return false;
      if (await Bun.file(pathOf(at.volumeId, fileId)).exists()) return true;
      return (await folder.find(at.volumeId, fileId)) !== null;
    },

    async status(): Promise<StorageStatus> {
      await ready;
      const files = await cachedFiles(dir);
      const keptOnes = await keptPaths();
      const used = totalSize(files);
      const kept = totalSize(files.filter((f) => keptOnes.has(f.path)));
      const room = used + (await freeSpace());
      return { cap, used, kept, caps: capChoices(room, cap) };
    },

    // The part of the Volume that is on disk. `images` is the count of
    // full-size Images in the Astia list, or null before the cache gets the
    // list. `cached` counts them here or in the attached Offload folder.
    // `bytes` is the space of its files here, with the thumbnails. The function
    // never asks Astia.
    async onDisk(volumeId: string): Promise<VolumeOnDisk> {
      const { files, bytes } = await imagesHere(volumeId);
      const away = new Set(await folder.names(volumeId));
      const listed = await astia.cachedImages(volumeId);
      return {
        images: listed?.length ?? null,
        cached: (listed ?? []).filter(
          (id) => files.has(`${id}.jpg`) || away.has(`${id}.jpg`)
        ).length,
        bytes
      };
    },

    // The ids of the Volumes with an Image on disk, or that are Offloaded.
    async volumes() {
      const listed = await Promise.all(
        (await volumeDirs(dir)).map(async (volume) => {
          const names = await readdir(volume).catch(() => []);
          const kept = names.some((n) => n.endsWith('.jpg') || n === OFFLOADED);
          return kept ? [volume] : [];
        })
      );
      return listed.flat().map((path) => basename(path));
    },

    // Offloads the Volume. It fetches the Images in `images` that are not on
    // disk yet. Then it removes every other full-size Image. After that, the
    // cache fetches no Image of the Volume and does not prune the kept Images,
    // until a person brings it back. The thumbnails stay. When Astia fails, the
    // function throws and offloads nothing.
    async offload(volumeId: string, images: number[]) {
      await folder.ready();
      const marker = join(dir, volumeId, OFFLOADED);
      // The Volume can be Offloaded already. Then it stays as it is until the
      // cited Images are on disk.
      const before = await keptOf(volumeId);
      await rm(marker, { force: true });
      try {
        await Promise.all(
          images.map(async (n) => {
            await fetchKept(volumeId, n);
          })
        );
      } catch (err) {
        if (before !== null) await Bun.write(marker, JSON.stringify(before));
        throw err;
      }
      const full = await astia.volumeImages(volumeId, 'full');
      const sorted = images.toSorted((a, b) => a - b);
      const files = sorted.flatMap((n) => full[n - 1] ?? []);
      const keep = new Set(files);
      const leaving = await onDisk(
        full.filter((id) => !keep.has(id)),
        volumeId
      );
      const away = {
        images: leaving.length + (before?.away.images ?? 0),
        bytes: totalSize(leaving) + (before?.away.bytes ?? 0)
      };
      const kept: Kept = { images: sorted, files, away };
      await mkdir(join(dir, volumeId), { recursive: true });
      await Bun.write(marker, `${JSON.stringify(kept)}\n`);
      // The files go into the Offload folder, if one is set. Without a folder,
      // the cache deletes them.
      await folder.moveIn(volumeId, leaving);
      await Promise.all(
        leaving.map(async ({ from }) => {
          await rm(from, { force: true });
        })
      );
    },

    // True when an entry can be cited on the Image. This is any Image of a
    // Volume that is not Offloaded, and the kept Images of an Offloaded Volume.
    async keeps(at: ImageRef) {
      const kept = await keptOf(at.volumeId);
      return kept === null || kept.images.includes(at.image);
    },

    offloadFolder: folder,

    async isOffloaded(volumeId: string) {
      return (await keptOf(volumeId)) !== null;
    },

    // The offloaded full-size Images of an Offloaded Volume and their bytes.
    // The result is null for a Volume that is not Offloaded.
    async offloadedOf(volumeId: string) {
      return (await keptOf(volumeId))?.away ?? null;
    },

    // The bytes that an offload would free when it keeps the Images in
    // `images`. The result is null while the cache has no Astia list of the
    // Volume. The function never asks Astia.
    async freedBy(volumeId: string, images: number[]) {
      const full = await astia.cachedImages(volumeId);
      if (full === null) return null;
      const keep = new Set(images.map((n) => full[n - 1]));
      const leaving = full.filter((id) => !keep.has(id));
      return totalSize(await onDisk(leaving, volumeId));
    },

    // Copies the Images of the Volume back from the Offload folder. The folder
    // keeps its copies. The Images that are not in the folder come from Astia
    // again, as for any Volume. When the folder is set and away, the function
    // throws FolderAwayError and brings back nothing.
    async bringBack(volumeId: string) {
      try {
        await folder.copyOut(volumeId, join(dir, volumeId));
      } finally {
        // Some files can arrive also when the copy fails.
        cacheRoom.forget();
      }
      await rm(join(dir, volumeId, OFFLOADED), { force: true });
    },

    // Copies into the Offload folder every Image on disk that the folder does
    // not have whole. Such Images came before the folder was set, or while it
    // was away, or their copy stopped. Then the function removes the Images of
    // an old filming from the folder. A switch to a new scan while the folder
    // was away leaves them there. The function compares only names and sizes
    // and does not ask Astia, so it is quick.
    async archive() {
      for (const { path } of await cachedFiles(dir)) {
        // eslint-disable-next-line no-await-in-loop -- one file at a time
        await folder
          .keep(basename(dirname(path)), basename(path), path)
          // The function ignores a file that a prune removed in the meantime.
          // It still copies the rest.
          .catch(() => undefined);
      }
      for (const volumeId of await folder.volumes()) {
        // eslint-disable-next-line no-await-in-loop -- one Volume at a time
        await dropOldFilming(volumeId);
      }
    },

    // Removes the Images of the Volume and its folder.
    async remove(volumeId: string) {
      await rm(join(dir, volumeId), { recursive: true, force: true });
    },

    // Saves the cap of the install and makes the cache fit it at once.
    async setCap(bytes: number) {
      await ready;
      await saveSetting(settingsFile, 'scanCacheBytes', bytes);
      cap = bytes;
      await prune(null);
    },

    // Removes every Image except the kept Images of Offloaded Volumes, because
    // the cache does not fetch those again. Then it removes the empty folders
    // of the Volumes.
    async clear() {
      const files = await cachedFiles(dir);
      const kept = await keptPaths();
      await Promise.all(
        files
          .filter((f) => !kept.has(f.path))
          .map(async (f) => {
            await rm(f.path, { force: true });
          })
      );
      const volumes = await volumeDirs(dir);
      // A folder that a fetch still writes into stays.
      await Promise.all(volumes.map((v) => rmdir(v).catch(() => undefined)));
    }
  };
}

export type Cache = ReturnType<typeof openCache>;

// The size in pixels of the full-size Image, from the header of its JPEG,
// through the cache. The result is null when the size is not available.
export async function imageSize(cache: Cache, at: ImageRef) {
  const path = await cache
    .image(at, 'full', new AbortController().signal)
    .catch(() => null);
  if (path === null) return null;
  return jpegSize(
    await Bun.file(path)
      .slice(0, 1 << 18)
      .bytes()
  );
}
