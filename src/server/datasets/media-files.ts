// The media files of a dataset, in its media folder. The content of each file
// gives its name (a hash and its extension). So the app stores the same file
// only one time, and no two names clash.

import { createHash } from 'node:crypto';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

// Stores the bytes under their name, unless they exist. The result is the name.
export async function storeMediaFile(
  bytes: Uint8Array,
  ext: string,
  mediaDir: string
): Promise<string> {
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
  const name = `${hash}${ext.toLowerCase()}`;
  const target = join(mediaDir, name);
  if (!(await Bun.file(target).exists())) {
    await mkdir(mediaDir, { recursive: true });
    await Bun.write(target, bytes);
  }
  return name;
}

// Removes a stored file. A missing file is not an error.
export async function removeMediaFile(name: string, mediaDir: string) {
  await rm(join(mediaDir, name), { force: true });
}
