import { mkdir, rename, stat } from 'node:fs/promises';
import { dirname } from 'node:path';

import { trusted } from '@/shared/trusted';

// The result is null when there is no file. The function throws when it cannot
// read the file.
export async function readIfThere<T>(path: string) {
  const file = Bun.file(path);
  return (await file.exists()) ? trusted<T>(await file.json()) : null;
}

// It changes when the file changes.
export async function fileStamp(path: string) {
  const info = await stat(path).catch(() => null);
  return info === null ? '-' : `${info.mtimeMs}:${info.size}`;
}

// Writes the whole file under another name, then renames it over the file. Thus
// a reader never sees half of it.
export async function writeJson(path: string, value: unknown) {
  await mkdir(dirname(path), { recursive: true });
  const part = `${path}.part`;
  await Bun.write(part, `${JSON.stringify(value, null, 2)}\n`);
  await rename(part, path);
}
