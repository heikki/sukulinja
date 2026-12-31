// The settings of the install, in `settings.local.json` of the data folder: the
// cap of Storage, the Offload folder, the browser of links and the switch of
// SSHY.

import { join } from 'node:path';

import { trusted } from '@/shared/trusted';

export function settingsFileOf(dataDir: string) {
  return join(dataDir, 'settings.local.json');
}

// The result is empty when the file is missing or not readable.
export async function readSettings(file: string) {
  const none: Record<string, unknown> = {};
  const settings = Bun.file(file);
  if (!(await settings.exists())) return none;
  const read = trusted<typeof none | null>(
    await settings.json().catch(() => null)
  );
  return read ?? none;
}

export async function saveSetting(file: string, key: string, value: unknown) {
  const saved = { ...(await readSettings(file)), [key]: value };
  await Bun.write(file, `${JSON.stringify(saved, null, 2)}\n`);
}
