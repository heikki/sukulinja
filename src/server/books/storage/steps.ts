// The next steps of Storage for a Volume. They come from the data about the
// Volume and from the state of the Offload folder. The app does not offer a
// step that needs an absent folder.

import { isWhole } from '@/shared/storage';
import type {
  DownloadStatus,
  StorageSteps,
  VolumeOnDisk
} from '@/shared/types';

export type FolderState = 'none' | 'attached' | 'away';

interface Has {
  // False when Astia has no scans of the Volume. Its Images can then come from
  // SSHY, one at a time.
  downloadable: boolean;
  onDisk: VolumeOnDisk;
  download: DownloadStatus | null;
  offloaded: { images: number; bytes: number } | null;
}

// The download of an Offloaded Volume first brings it back from the Offload
// folder, so it waits for the folder. When no folder is set any more, the step
// is a plain download.
function bringingBack(folder: FolderState): StorageSteps['move'] {
  if (folder === 'away') return null;
  return folder === 'attached' ? 'bringBack' : 'start';
}

// A download in progress can stop. An Offloaded Volume comes back first. Other
// Volumes download until they are whole. But when Astia scanned the Volume
// again, the only next step is a switch to the new filming.
function downloadStep(
  { onDisk, download, offloaded }: Has,
  folder: FolderState
): StorageSteps['move'] {
  if (download?.state === 'queued' || download?.state === 'downloading') {
    return 'stop';
  }
  if (offloaded !== null) return bringingBack(folder);
  if (download?.error === 'rescanned' || isWhole(onDisk)) return null;
  return 'start';
}

// The `move` step. A Volume that the app does not download has none. Else it is
// the download step. When there is none, a whole Volume on disk can go into the
// attached Offload folder. Download, bring back and offload never occur
// together, so one button holds them.
function moveStep(has: Has, folder: FolderState): StorageSteps['move'] {
  if (!has.downloadable) return null;
  const download = downloadStep(has, folder);
  if (download !== null) return download;
  const { onDisk, offloaded } = has;
  const offloads =
    folder === 'attached' &&
    offloaded === null &&
    onDisk.bytes > 0 &&
    isWhole(onDisk);
  return offloads ? 'offload' : null;
}

// The `trash` step. It removes all of the Volume from disk and from the Offload
// folder, Offloaded or not. There is no step while the folder is away, because
// the files there cannot go.
function trashStep(
  { onDisk }: Has,
  folder: FolderState
): StorageSteps['trash'] {
  if (folder === 'away') return null;
  const here = folder === 'none' ? onDisk.bytes : onDisk.cached;
  return here > 0 ? 'remove' : null;
}

export function stepsOf(has: Has, folder: FolderState): StorageSteps {
  return {
    move: moveStep(has, folder),
    trash: trashStep(has, folder)
  };
}
