// Finds the pins on the Images of a Volume that are on the current Astia
// filming. Resolution, the saves and the Re-scan report read pins through this
// module.
//
// A pin on an Image keeps the Astia file id of the Image, which tells its
// filming. After a Re-scan, an Image number can hold another page. Thus a pin
// on the replaced filming is stale. The app leaves it out with its Box, as if
// it was never saved, until a person pins the page or record again. A pin
// without an Image, or a pin from before file ids, has no known filming. It
// counts as current.

import type { Astia } from '../astia/astia';
import type { Pins } from './types';

// The filming of a Volume: the file ids of its Images, in Image order.
export interface Filming {
  volumeId: string;
  files: string[];
}

interface OnImage {
  image?: number;
  fileId?: string;
}

interface Split<T> {
  current: T[];
  stale: T[];
}

// The current Astia filming of the Volume.
export async function filmingOf(astia: Astia, volumeId: string) {
  const filming: Filming = {
    volumeId,
    files: await astia.volumeImages(volumeId)
  };
  return filming;
}

// The Astia file id of the Image in the filming. A pin on the Image saves it.
export function fileOf(filming: Filming, image: number) {
  const fileId = filming.files[image - 1];
  return fileId === undefined ? {} : { fileId };
}

function madeOn(filming: Filming, pin: OnImage) {
  return (
    pin.image === undefined ||
    pin.fileId === undefined ||
    filming.files[pin.image - 1] === pin.fileId
  );
}

// Splits the pins on the Volume of the filming into the pins on this filming
// and the other pins.
export function split<T extends OnImage>(
  filming: Filming,
  pins: readonly T[]
): Split<T> {
  const out: Split<T> = { current: [], stale: [] };
  for (const pin of pins) {
    (madeOn(filming, pin) ? out.current : out.stale).push(pin);
  }
  return out;
}

// True when the filming leaves out a pin on its Volume. This is a pin on
// another filming of the same Volume. The function says nothing about a pin of
// another Volume.
export function leavesOut(
  filming: Filming,
  pin: OnImage & { volumeId: string }
) {
  return pin.volumeId === filming.volumeId && !madeOn(filming, pin);
}

// Splits the Page pins and the Record pins of the Volume.
export function splitVolume(filming: Filming, pins: Pins) {
  const own = pins.volumes[filming.volumeId];
  const pages = split(filming, own?.pages ?? []);
  const records = split(filming, own?.records ?? []);
  return {
    current: { pages: pages.current, records: records.current },
    stale: { pages: pages.stale, records: records.stale }
  };
}
