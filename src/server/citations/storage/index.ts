// Storage: the parts of Astia Volumes on this computer, and the steps between
// them. Storage has the Images under the cap of the install (the cache), the
// downloads, the kept Images of Offloaded Volumes, and the Offload folder. The
// app reads Images from the Offload folder and offloads Images into it. Storage
// has two interfaces:
//
// - `images`, for the Scan viewer, Vision Match and a Re-scan. It gives an
//   Image, which it fetches from Astia if necessary. It tells whether an Image
//   is here, and whether an entry can be cited on it.
// - `volumes`, for the Volumes tab and Settings. It tells what Storage has of a
//   Volume. It downloads, offloads, brings back and removes a Volume. It also
//   sets the cap, clears the cache and sets the Offload folder.
//
// This module keeps the order of the parts of a step. For example, it drops a
// download before it removes the files of the download, and it removes from the
// folder before the disk. It also keeps the Images of an Offloaded Volume, and
// no step removes them. When the Offload folder is away, a step that needs it
// throws FolderAwayError and does nothing.

import type {
  DownloadStatus,
  StorageSteps,
  VolumeOnDisk
} from '@/common/types';

import type { Astia, ImageRef, ImageSize } from '../astia/astia';
import { imageSize, openCache } from './cache';
import { openDownloads } from './downloads';
import type { DownloadOptions } from './downloads';
import { stepsOf } from './steps';
import type { FolderState } from './steps';

export { CAPS, OffloadedError } from './cache';
export { FolderAwayError } from './folder';
export type { DownloadOptions } from './downloads';

// The data of Storage about a Volume: the part on disk, the download in this
// run, and the offloaded part of an Offloaded Volume. It also gives the next
// steps.
export interface Stored {
  onDisk: VolumeOnDisk;
  download: DownloadStatus | null;
  offloaded: { images: number; bytes: number } | null;
  next: StorageSteps;
}

export function openStorage({
  astia,
  root,
  citedImages,
  downloads: downloadOptions,
  freeSpace
}: {
  astia: Astia;
  // The data folder. It has the Images in `.astia-images` and the settings in
  // `settings.local.json`.
  root: string;
  // The numbers of the Images of the Volume that Citations of any dataset link.
  // An offload keeps them. The function throws when it cannot know them.
  citedImages: (volumeId: string) => Promise<number[]>;
  downloads?: DownloadOptions;
  // The free space for the offered caps. The default is the free space of the
  // disk.
  freeSpace?: () => Promise<number>;
}) {
  const cache = openCache({ astia, root, freeSpace });
  const downloads = openDownloads({ astia, cache }, downloadOptions);
  const folder = cache.offloadFolder;
  // Copies the files that came while the Offload folder was away into it now.
  void cache.archive().catch(() => undefined);

  const images = {
    // The file of an Image of a Volume, numbered from 1. Storage fetches it if
    // necessary. The result is null when the Volume has no such Image. The
    // function throws OffloadedError for an Image that an Offloaded Volume does
    // not keep. It throws NoImageError when Astia no longer has the Image, and
    // AstiaError when Astia fails.
    image: async (at: ImageRef, size: ImageSize, signal: AbortSignal) =>
      await cache.image(at, size, signal),
    // True when the full-size Image is here already, on disk or in the Offload
    // folder.
    isCached: async (at: ImageRef) => await cache.isCached(at),
    // True when an entry can be cited on the Image. This is any Image of a
    // Volume that is not Offloaded, and the kept Images of an Offloaded Volume.
    citable: async (at: ImageRef) => await cache.keeps(at),
    // The size in pixels of the full-size Image, or null when the size is not
    // available.
    sizeOf: async (at: ImageRef) => await imageSize(cache, at),
    // Asks Astia again for the list of the Volume, and removes the Images of
    // the old filming. This is a switch to a Re-scan.
    refresh: async (volumeId: string) => {
      await cache.refresh(volumeId);
    }
  };

  async function folderState(): Promise<FolderState> {
    const set = await folder.status();
    if (set === null) return 'none';
    return set.attached ? 'attached' : 'away';
  }

  // The data of Storage about the Volume. With `digitized` false, there is
  // nothing to download. Astia gives this value for a Volume with no scans.
  async function stored(volumeId: string, digitized = true): Promise<Stored> {
    const has = {
      onDisk: await cache.onDisk(volumeId),
      download: downloads.of(volumeId),
      offloaded: await cache.offloadedOf(volumeId)
    };
    return {
      ...has,
      next: stepsOf({ ...has, digitized }, await folderState())
    };
  }

  const volumes = {
    of: stored,

    // The Volumes with something here: Images on disk, an offload, or a
    // download in this run.
    async here() {
      return [
        ...new Set([
          ...(await cache.volumes()),
          ...downloads.list().map((d) => d.volumeId)
        ])
      ];
    },

    // Every unfinished download in this run.
    downloads: () => downloads.list(),

    // Downloads the Volume, or continues the download. An Offloaded Volume
    // first comes back from the Offload folder, and the download fetches only
    // the rest.
    async download(volumeId: string) {
      if (await cache.isOffloaded(volumeId)) await cache.bringBack(volumeId);
      downloads.start(volumeId);
    },

    // Stops the download. The fetched files stay.
    stop(volumeId: string) {
      downloads.stop(volumeId);
    },

    // Moves every full-size Image except the cited Images off the disk. They go
    // into the Offload folder, when one is set. Storage fetches no Image of the
    // Volume again until the next download. The function throws and offloads
    // nothing when it cannot know the cited Images, or when Astia fails.
    async offload(volumeId: string) {
      await downloads.drop(volumeId);
      await cache.offload(volumeId, await citedImages(volumeId));
    },

    // The bytes that an offload would free. The result is null when Storage
    // cannot know them without Astia.
    async offloadFrees(volumeId: string) {
      const cited = await citedImages(volumeId).catch(() => null);
      return cited === null ? null : await cache.freedBy(volumeId, cited);
    },

    // Removes the Images of the Volume from the disk and from the Offload
    // folder. The facts stay. The folder goes first, so nothing is removed when
    // the folder is away.
    async remove(volumeId: string) {
      await downloads.drop(volumeId);
      await folder.forget(volumeId);
      await cache.remove(volumeId);
    },

    // The space on disk, the cap, and the offered caps.
    status: async () => await cache.status(),
    // Sets the cap and makes the cache fit it at once.
    setCap: async (bytes: number) => {
      await cache.setCap(bytes);
    },
    // Removes every Image except the kept Images of Offloaded Volumes.
    clear: async () => {
      await cache.clear();
    },

    // The set Offload folder and whether it is attached, or null for no folder.
    folder: async () => await folder.status(),
    // Sets the Offload folder. Null removes the folder. A new folder gets a
    // copy of each file on disk that it does not have whole. The function
    // throws FolderAwayError for a path that is not a folder.
    async setFolder(path: string | null) {
      await folder.set(path);
      if (path !== null) void cache.archive().catch(() => undefined);
    }
  };

  return {
    images,
    volumes,
    // The facts of the Volumes in the Offload folder, beside their Images. The
    // facts archive uses them.
    folderFacts: {
      facts: async (volumeId: string) => await folder.facts(volumeId),
      keepFacts: async (volumeId: string, text: string) => {
        await folder.keepFacts(volumeId, text);
      },
      volumes: async () => await folder.volumes()
    }
  };
}

export type Storage = ReturnType<typeof openStorage>;
export type StorageImages = Storage['images'];
export type StorageVolumes = Storage['volumes'];
export type FolderFacts = Storage['folderFacts'];
