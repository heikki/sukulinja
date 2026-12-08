// Cuts a region from an image with only Bun. Bun.Image decodes, scales and
// encodes, but it cannot crop. Thus the module makes a PNG of the raw pixels.
// It cuts the rows of that PNG and writes the result back as a PNG.

import { readPng, writePng } from '@/server/common/png';

// A part of an image, in pixels from its top left.
interface PixelBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

// Cuts the image `input` to `box` and gives a PNG. `input` can be any format
// that Bun.Image reads.
export async function cropImage(input: Uint8Array | string, box: PixelBox) {
  const png = await new Bun.Image(input).png({ compressionLevel: 0 }).bytes();
  const raw = readPng(png);
  const left = Math.max(0, Math.min(box.left, raw.width - 1));
  const top = Math.max(0, Math.min(box.top, raw.height - 1));
  const width = Math.min(box.width, raw.width - left);
  const height = Math.min(box.height, raw.height - top);
  const stride = raw.width * raw.channels;
  const cut = width * raw.channels;
  const pixels = new Uint8Array(cut * height);
  for (let y = 0; y < height; y++) {
    const from = (top + y) * stride + left * raw.channels;
    pixels.set(raw.pixels.subarray(from, from + cut), y * cut);
  }
  return writePng({ ...raw, width, height, pixels });
}
