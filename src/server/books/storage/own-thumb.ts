import { rename } from 'node:fs/promises';

import { scaledJpeg } from '@/server/common/scaled-jpeg';

// The short edge of the thumbnail, in pixels.
const THUMB_EDGE = 250;

// Makes the thumbnail at `path` from the full-size Image at `full`. The result
// is false when that Image is not readable.
export async function makeThumb(full: string, path: string) {
  const bytes = await scaledJpeg(full, THUMB_EDGE);
  if (bytes === null) return false;
  const part = `${path}.${crypto.randomUUID()}.part`;
  await Bun.write(part, bytes);
  await rename(part, path);
  return true;
}
