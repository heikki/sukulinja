// The one-time migration for the change of 2026-11-24 (ADR-0032). From that
// date, two Page pins with no pages skip the Images between them. The migration
// writes the pins of every Volume again, so they skip the same Images as before
// (joiningSkips). It does this in pins.local.json of the data folder and in the
// facts copies of the Offload folder. The cached Astia lists of the data folder
// tell which pins are on the shown filming.
//
// Run it by hand with the app closed, before the version with joined skips
// opens the folder: scripts/join-skips.ts. The migration marks a done folder
// and never writes it again, because joined pins would come apart.

import { readdir, rename } from 'node:fs/promises';
import { join } from 'node:path';

import { joiningSkips } from '@/common/page-numbering';

import { openAstia } from '../astia/astia';
import { FACTS } from '../storage/folder';
import { readLocalFile, withLock, writeLocalFile } from './files';
import type { VolumePins } from './types';

const DONE = '.skips-joined';

// The Image file ids of the shown filming of a Volume, from the cached Astia
// lists of the data folder. The result is null when no list is cached.
type FilesOf = (volumeId: string) => Promise<string[] | null>;

// The cached Astia lists of the data folder.
export function cachedFiles(dataFolder: string): FilesOf {
  const astia = openAstia(join(dataFolder, '.astia-cache'));
  return async (volumeId) => await astia.cachedImages(volumeId);
}

// The pins of the Volume, changed so that they skip the same Images as before.
// A pin of a filming that `files` does not list does not count here, because
// the page count also leaves it out. The result also tells whether a pin
// changed.
function joined(volume: VolumePins, files: string[] | null) {
  const pages = joiningSkips(
    volume.pages,
    (p) =>
      files === null ||
      p.fileId === undefined ||
      files[p.image - 1] === p.fileId
  );
  const changed = JSON.stringify(pages) !== JSON.stringify(volume.pages);
  return { volume: { ...volume, pages }, changed };
}

// Runs `run` only when the folder is not migrated yet. It marks the folder
// before `run`. Thus a stopped run never runs again over the migrated pins.
async function once(folder: string, run: () => Promise<string[]>) {
  const done = Bun.file(join(folder, DONE));
  if (await done.exists()) return null;
  await Bun.write(done, `${new Date().toISOString()}\n`);
  return await run();
}

// Writes a temporary file and then moves it in. Thus a copy is never
// incomplete.
async function writeWhole(path: string, value: unknown) {
  const part = `${path}.${crypto.randomUUID()}.part`;
  await Bun.write(part, JSON.stringify(value, null, 2));
  await rename(part, path);
}

// Migrates the pins of the data folder. The result gives the ids of the changed
// Volumes, or null when the folder was migrated already.
export async function joinSkipsInDataFolder(
  folder: string,
  filesOf: FilesOf = cachedFiles(folder)
) {
  return await once(folder, async () => {
    const localFile = join(folder, 'pins.local.json');
    if (!(await Bun.file(localFile).exists())) return [];
    return await withLock(join(folder, 'pins.lock'), async () => {
      const local = await readLocalFile(localFile);
      const changed: string[] = [];
      for (const [id, volume] of Object.entries(local.volumes)) {
        // eslint-disable-next-line no-await-in-loop -- one cached list at a time
        const now = joined(volume, await filesOf(id));
        if (now.changed) changed.push(id);
        local.volumes[id] = now.volume;
      }
      await writeLocalFile(localFile, local);
      return changed;
    });
  });
}

// Migrates the facts copies of the Offload folder. It writes each copy again in
// its place, with all its data. The result gives the ids of the changed
// Volumes, or null when the folder was migrated already.
export async function joinSkipsInOffloadFolder(
  folder: string,
  filesOf: FilesOf
) {
  return await once(folder, async () => {
    const changed: string[] = [];
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const path = join(folder, entry.name, FACTS);
      const file = Bun.file(path);
      // eslint-disable-next-line no-await-in-loop -- one small file at a time
      if (!(await file.exists())) continue;
      // eslint-disable-next-line no-await-in-loop -- as above
      const copy = (await file.json()) as VolumePins;
      // eslint-disable-next-line no-await-in-loop -- as above
      const now = joined(copy, await filesOf(entry.name));
      if (!now.changed) continue;
      changed.push(entry.name);
      // eslint-disable-next-line no-await-in-loop -- as above
      await writeWhole(path, now.volume);
    }
    return changed;
  });
}
