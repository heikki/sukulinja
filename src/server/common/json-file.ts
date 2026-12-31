import { mkdir, rename } from 'node:fs/promises';
import { dirname } from 'node:path';

// Writes the whole file under another name, then renames it over the file. Thus
// a reader never sees half of it.
export async function writeJson(path: string, value: unknown) {
  await mkdir(dirname(path), { recursive: true });
  const part = `${path}.part`;
  await Bun.write(part, `${JSON.stringify(value, null, 2)}\n`);
  await rename(part, path);
}
