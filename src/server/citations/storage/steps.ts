// The next steps of Storage for a Volume. They come from the data about the
// Volume and from the state of the Offload folder. The app does not offer a
// step that needs an absent folder.

import { isWhole } from '@/common/storage';
import type {
  DownloadStatus,
  StorageSteps,
  VolumeOnDisk
} from '@/common/types';

// The state of the Offload folder: not set, set and attached, or set and away.
export type FolderState = 'none' | 'attached' | 'away';

interface Has {
  // True when Astia has scans of the Volume. The value is true unless Astia
  // says otherwise.
  digitized: boolean;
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

// The download step. A download in progress can stop. A Volume with no scans
// has no step. An Offloaded Volume comes back first. Other Volumes download
// until they are whole. But when Astia scanned the Volume again, the only next
// step is a switch to the new filming.
function downloadStep(
  { digitized, onDisk, download, offloaded }: Has,
  folder: FolderState
): StorageSteps['move'] {
  if (download?.state === 'queued' || download?.state === 'downloading') {
    return 'stop';
  }
  if (!digitized) return null;
  if (offloaded !== null) return bringingBack(folder);
  if (download?.error === 'rescanned' || isWhole(onDisk)) return null;
  return 'start';
}

// The `move` step. It is the download step. When there is none, a whole Volume
// on disk can go into the attached Offload folder. Download, bring back and
// offload never occur together, so one button holds them.
function moveStep(has: Has, folder: FolderState): StorageSteps['move'] {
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
