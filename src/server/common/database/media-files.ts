// The media files of a dataset, in its media folder. The content of each file
// gives its name (a hash and its extension). So the app stores the same file
// only one time, and no two names clash.

import { createHash } from 'node:crypto';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

// Two extensions of one format give one name.
const SAME_EXT: Record<string, string> = { '.jpeg': '.jpg', '.tiff': '.tif' };

export function mediaFileName(bytes: Uint8Array, ext: string) {
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
  const lower = ext.toLowerCase();
  return `${hash}${SAME_EXT[lower] ?? lower}`;
}

// The name of a media file with no extension. Two files with the same content
// have the same one.
export function contentOf(name: string) {
  const dot = name.lastIndexOf('.');
  return dot === -1 ? name : name.slice(0, dot);
}

// Stores the bytes under their name, unless they exist. The result is the name.
export async function storeMediaFile(
  bytes: Uint8Array,
  ext: string,
  mediaDir: string
): Promise<string> {
  const name = mediaFileName(bytes, ext);
  await writeIfMissing(name, bytes, mediaDir);
  return name;
}

// Writes the bytes to the media file with this name, unless it exists.
export async function writeIfMissing(
  name: string,
  bytes: Uint8Array,
  mediaDir: string
) {
  const target = join(mediaDir, name);
  if (!(await Bun.file(target).exists())) {
    await mkdir(mediaDir, { recursive: true });
    await Bun.write(target, bytes);
  }
}

// A missing file is not an error.
export async function removeMediaFile(name: string, mediaDir: string) {
  await rm(join(mediaDir, name), { force: true });
}
