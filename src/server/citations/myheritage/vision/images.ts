// Gets full-size Images for the vision model through Storage. It gets one Image
// at a time, with a gap between the fetches from Astia. Thus a large run does
// not overload the archive. It reads cached Images at once. The fetched Images
// stay for the Scan viewer.
//
// A scan is about 6700 × 5200 px and up to 8 MB, which is more than the API
// accepts. The models read at most 2576 px on the long edge and 3.75 MP. Thus
// the module scales each scan to fit before it sends it. It uses Bun.Image,
// which works on all systems.

import type { ImageRef } from '../../astia/astia';
import type { StorageImages } from '../../storage';
import { cropImage } from './crop';

const GAP_MS = 1000;
const MAX_EDGE = 2576;
const MAX_PIXELS = 3.75e6;
const JPEG_QUALITY = 85;

// The longest edge that keeps the scan within the limits of the models. The
// function also enlarges a region of a scan up to these limits, because the
// models read small handwriting better then.
function fittedEdge(width: number, height: number, enlarge: boolean) {
  const area = Math.sqrt(MAX_PIXELS / (width * height));
  const most = Math.min(MAX_EDGE / Math.max(width, height), area);
  const scale = enlarge ? most : Math.min(1, most);
  return Math.floor(Math.max(width, height) * scale);
}

// A part of a scan, in fractions of its width and height from its top left
// corner.
export interface Region {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Scan {
  bytes: Uint8Array;
  // The scaled size. The coordinates of the model refer to this size.
  width: number;
  height: number;
}

// Scales the image `input`, or its `region`, for the request.
export async function fitted(
  input: Uint8Array | string,
  region: Region | null
): Promise<Scan> {
  const whole = await new Bun.Image(input).metadata();
  let from = input;
  let { width, height } = whole;
  if (region !== null) {
    width = Math.round(whole.width * region.width);
    height = Math.round(whole.height * region.height);
    from = await cropImage(input, {
      left: Math.round(whole.width * region.left),
      top: Math.round(whole.height * region.top),
      width,
      height
    });
  }
  const edge = fittedEdge(width, height, region !== null);
  const scale = edge / Math.max(width, height);
  const scaled = {
    width: Math.round(width * scale),
    height: Math.round(height * scale)
  };
  const bytes = await new Bun.Image(from)
    .resize(scaled.width, scaled.height)
    .jpeg({ quality: JPEG_QUALITY })
    .bytes();
  return { bytes, ...scaled };
}

// Loads Images through Storage, one at a time. It loads a whole Image or a
// region of an Image.
export function pacedImages(images: Pick<StorageImages, 'image' | 'isCached'>) {
  let queue: Promise<unknown> = Promise.resolve();
  // Resolves when the next fetch from Astia can start.
  let gap: Promise<void> = Promise.resolve();

  async function load(at: ImageRef, region: Region | null) {
    const fetching = !(await images.isCached(at));
    if (fetching) {
      const wait = gap;
      gap = wait.then(async () => {
        await Bun.sleep(GAP_MS);
      });
      await wait;
    }
    const path = await images.image(at, 'full', new AbortController().signal);
    if (path === null) {
      throw new Error(`Volume ${at.volumeId} has no Image ${at.image}`);
    }
    return await fitted(path, region);
  }

  return function pacedImage(at: ImageRef, region: Region | null = null) {
    const run = queue.then(async () => await load(at, region));
    queue = run.catch(() => undefined);
    return run;
  };
}
