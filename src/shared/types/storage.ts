// The answer of the `storage` operation, in bytes. `cap` is the maximum space
// for Astia Images, and `used` is the space that they use now. `kept` is the
// part of `used` that Offloaded Volumes keep. A clear does not remove it, and
// the cap does not remove it. `caps` lists the caps that you can choose.
export interface StorageStatus {
  cap: number;
  used: number;
  kept: number;
  caps: number[];
}

// The part of a Volume that Storage has on disk. `images` is the number of
// full-size Images in the Astia list. It is null until the app gets the list.
// `bytes` is the space of the files.
export interface VolumeOnDisk {
  images: number | null;
  cached: number;
  bytes: number;
}

// A person can stop it, or an error can stop it. The errors are: the app cannot
// reach Astia, Astia gives no image for a file that it lists, or Astia scanned
// the Volume again. The list does not show a finished download. The disk tells
// the result.
export type DownloadState = 'queued' | 'downloading' | 'stopped';

// 'sshy' is a Volume with Images from SSHY. The app does not download those as a
// whole.
export type DownloadError = 'unreachable' | 'no-image' | 'rescanned' | 'sshy';

export interface DownloadStatus {
  volumeId: string;
  state: DownloadState;
  error: DownloadError | null;
}

// The next step of Storage for a Volume, as the buttons of its row offer it.
// `move` starts the download, brings the Images back from the Offload folder
// and downloads the rest, stops the download, or offloads. `trash` removes all
// Images from disk and from the Offload folder. Null means no step, for example
// when the Offload folder is away.
export interface StorageSteps {
  move: 'start' | 'bringBack' | 'stop' | 'offload' | null;
  trash: 'remove' | null;
}

export interface OffloadFolder {
  path: string;
  attached: boolean;
}
