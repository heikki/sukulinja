// Rules about the Storage of a Volume that the client and the server share.

import type { VolumeOnDisk } from './types';

// True when every Image in the Astia list of the Volume is here, on disk or in
// the Offload folder. Then there is nothing to download.
export function isWhole(d: VolumeOnDisk) {
  return d.images !== null && d.images > 0 && d.cached === d.images;
}
