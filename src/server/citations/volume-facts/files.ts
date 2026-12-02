// The files of the pins in a data folder. More than one process can save into
// one folder at the same time, for example the dev server and the app. Each
// save takes pins.lock, reads pins.local.json again, applies all its changes,
// and renames a whole new file over it. Reads take no lock, because the rename
// makes sure that they never see half a file.

import { rename, rm, stat, writeFile } from 'node:fs/promises';

import type { Pins } from './types';

const LOCK_RETRY_MS = 10;
const LOCK_WAIT_MS = 5000;
// A lock older than this is from a process that stopped while it held the lock.
// No save takes this long.
const LOCK_STALE_MS = 30_000;

// The pins of the local file. The datasets now keep the Record pins and
// Reference pins (record-links.ts). The pins left here are the pins that no
// dataset cites.
export type LocalPins = Pins;

// Writes the whole file under another name, then renames it over the file. Thus
// a reader never sees half of it.
async function writeJson(path: string, value: unknown) {
  const part = `${path}.part`;
  await Bun.write(part, `${JSON.stringify(value, null, 2)}\n`);
  await rename(part, path);
}

async function readIfThere<T>(path: string) {
  const file = Bun.file(path);
  return (await file.exists()) ? ((await file.json()) as T) : null;
}

// Reads the local pins. There are none when the file does not exist yet.
export async function readLocalFile(path: string): Promise<LocalPins> {
  const local = await readIfThere<Partial<LocalPins>>(path);
  return { volumes: local?.volumes ?? {}, references: local?.references ?? {} };
}

export async function writeLocalFile(path: string, local: LocalPins) {
  await writeJson(path, local);
}

export async function fileStamp(path: string) {
  const info = await stat(path).catch(() => null);
  return info === null ? '-' : `${info.mtimeMs}:${info.size}`;
}

// ---------------------------------------------------------------- the lock

// The time of the lock. This is the time in the lock, or the time of its file
// when the lock cannot be read yet.
async function takenAt(lock: string) {
  const held = await readIfThere<{ at?: number }>(lock).catch(() => null);
  if (typeof held?.at === 'number') return held.at;
  return (await stat(lock).catch(() => null))?.mtimeMs ?? null;
}

async function tryLock(lock: string) {
  try {
    await writeFile(
      lock,
      JSON.stringify({ pid: process.pid, at: Date.now() }),
      {
        flag: 'wx'
      }
    );
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') return false;
    throw err;
  }
}

// Runs `fn` with the lock. It tries again while another save holds the lock. It
// takes a lock from a process that stopped. It stops after `waitMs`.
export async function withLock<T>(
  lock: string,
  fn: () => Promise<T>,
  { waitMs = LOCK_WAIT_MS } = {}
) {
  const since = Date.now();
  // eslint-disable-next-line no-await-in-loop -- waiting on the other save
  while (!(await tryLock(lock))) {
    // eslint-disable-next-line no-await-in-loop -- as above
    const at = await takenAt(lock);
    if (at !== null && Date.now() - at > LOCK_STALE_MS) {
      // eslint-disable-next-line no-await-in-loop -- as above
      await rm(lock, { force: true });
      continue;
    }
    if (Date.now() - since >= waitMs) {
      throw new Error(`The pins are locked by another save: ${lock}`);
    }
    // eslint-disable-next-line no-await-in-loop -- as above
    await Bun.sleep(LOCK_RETRY_MS);
  }
  try {
    return await fn();
  } finally {
    await rm(lock, { force: true });
  }
}
