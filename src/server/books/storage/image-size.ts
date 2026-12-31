import type { ImageRef } from '@/server/books/astia/astia';
import { jpegSize } from '@/server/books/astia/jpeg';

import type { Cache } from './cache';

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
