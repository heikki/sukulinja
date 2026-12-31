// A lock on a file in the data folder. More than one process can save into one
// folder at the same time, for example the dev server and the app. A save takes
// the lock, reads the file again, and writes a whole new file.

import { rm, stat, writeFile } from 'node:fs/promises';

import { readIfThere } from './json-file';

const LOCK_RETRY_MS = 10;
const LOCK_WAIT_MS = 5000;
// A lock older than this is from a process that stopped while it held the lock.
// No save takes this long.
const LOCK_STALE_MS = 30_000;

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
    if (err instanceof Error && 'code' in err && err.code === 'EEXIST') {
      return false;
    }
    throw err;
  }
}

// It tries again while another save holds the lock. It takes a lock from a
// process that stopped. It stops after `waitMs`.
export async function withLock<T>(
  lock: string,
  fn: () => Promise<T>,
  { waitMs = LOCK_WAIT_MS } = {}
) {
  const since = Date.now();
  while (!(await tryLock(lock))) {
    const at = await takenAt(lock);
    if (at !== null && Date.now() - at > LOCK_STALE_MS) {
      await rm(lock, { force: true });
      continue;
    }
    if (Date.now() - since >= waitMs) {
      throw new Error(`The file is locked by another save: ${lock}`);
    }
    await Bun.sleep(LOCK_RETRY_MS);
  }
  try {
    return await fn();
  } finally {
    await rm(lock, { force: true });
  }
}
