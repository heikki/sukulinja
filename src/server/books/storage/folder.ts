// The Offload folder, for example on an external drive. It is an archive of
// every Image that the app fetches while the folder is attached. It has the
// same layout as Storage (`<volumeId>/<fileId>.jpg`). An offload moves the
// Images that a Volume does not keep into it. The app removes only two kinds of
// files from it. These are the Images of an old filming after a switch to a new
// scan, and the Images of a Volume that a person removes for good.
//
// The folder also keeps the facts of a Volume beside its Images (`facts.json`):
// its page numbers and their marks. Thus the folder holds the whole Volume. The
// app reads the facts from there while the folder is attached. Without a
// folder, an offload deletes them.

import {
  copyFile,
  mkdir,
  readdir,
  rename,
  rm,
  rmdir,
  stat
} from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';

import { readSettings, saveSetting } from '@/server/common/install-settings';
import type { OffloadFolder } from '@/shared/types';

const KEY = 'offloadFolder';
const FACTS = 'facts.json';

// Makes the folder of the Volume in the Offload folder. It never makes the
// Offload folder itself. Thus a copy that ends after the drive went away does
// not make a new folder in place of the drive.
async function volumeDir(folder: string, volumeId: string) {
  const dir = join(folder, volumeId);
  await mkdir(dir).catch((err: unknown) => {
    if (!(err instanceof Error && 'code' in err && err.code === 'EEXIST')) {
      throw err;
    }
  });
  return dir;
}

export class FolderAwayError extends Error {
  override name = 'FolderAwayError';
}

async function isDir(path: string) {
  return (await stat(path).catch(() => null))?.isDirectory() === true;
}

export function openFolder(settingsFile: string) {
  async function path() {
    const { [KEY]: saved } = await readSettings(settingsFile);
    return typeof saved === 'string' && isAbsolute(saved) ? saved : null;
  }

  // The folder when it is set and attached. The result is null when it is set
  // and away, and undefined when no folder is set.
  async function attached() {
    const folder = await path();
    if (folder === null) return undefined;
    return (await isDir(folder)) ? folder : null;
  }

  return {
    async status(): Promise<OffloadFolder | null> {
      const folder = await path();
      return folder === null
        ? null
        : { path: folder, attached: await isDir(folder) };
    },

    // Null removes the folder. A path that is not a folder is not set.
    async set(folder: string | null) {
      if (folder !== null && !(isAbsolute(folder) && (await isDir(folder)))) {
        throw new FolderAwayError(`not a folder: ${folder}`);
      }
      await saveSetting(settingsFile, KEY, folder);
    },

    async find(volumeId: string, fileId: string) {
      const folder = await attached();
      if (folder === undefined || folder === null) return null;
      const at = join(folder, volumeId, `${fileId}.jpg`);
      return (await Bun.file(at).exists()) ? at : null;
    },

    // Throws FolderAwayError when a folder is set and away. An offload waits
    // for the folder, so it does not delete the files that it would move.
    async ready() {
      if ((await attached()) === null) {
        throw new FolderAwayError('offload folder away');
      }
    },

    // When the folder is set and away, the function throws FolderAwayError and
    // moves nothing.
    async moveIn(
      volumeId: string,
      files: Array<{ from: string; fileId: string }>
    ) {
      const folder = await attached();
      if (folder === undefined) return;
      if (folder === null) throw new FolderAwayError('offload folder away');
      const dir = await volumeDir(folder, volumeId);
      await Promise.all(
        files.map(async ({ from, fileId }) => {
          // The folder usually has the file already, because the app keeps a
          // copy of each fetched Image there. A file of the same size is the
          // same file, so the function does not copy it again.
          const at = join(dir, `${fileId}.jpg`);
          const [source, there] = await Promise.all([
            stat(from),
            stat(at).catch(() => null)
          ]);
          // The function copies and then removes, because the folder is on
          // another drive.
          if (there?.size !== source.size) await copyFile(from, at);
          await rm(from, { force: true });
        })
      );
    },

    // The Volumes with files in the folder, when it is attached. Otherwise the
    // list is empty.
    async volumes() {
      const folder = await attached();
      if (folder === undefined || folder === null) return [];
      const entries = await readdir(folder, { withFileTypes: true });
      return entries.filter((e) => e.isDirectory()).map((e) => e.name);
    },

    // The names of the files of the Volume in the folder, when it is attached.
    // Otherwise the list is empty.
    async names(volumeId: string) {
      const folder = await attached();
      if (folder === undefined || folder === null) return [];
      return await readdir(join(folder, volumeId)).catch(() => []);
    },

    // Keeps a copy of a file of the Volume in the folder, when the folder is
    // attached and does not have the whole file. The source is fetched bytes or
    // a file on disk.
    async keep(volumeId: string, name: string, from: Uint8Array | string) {
      const folder = await attached();
      if (folder === undefined || folder === null) return;
      const at = join(folder, volumeId, name);
      // A file of the same size is the same file. A file of another size is a
      // stopped copy.
      const size =
        typeof from === 'string' ? (await stat(from)).size : from.byteLength;
      if ((await stat(at).catch(() => null))?.size === size) return;
      await volumeDir(folder, volumeId);
      // The function writes a temporary file and then moves it in. Thus a
      // stopped copy never shows as kept. The temporary file has a unique name,
      // because two copies can run at the same time.
      const part = `${at}.${crypto.randomUUID()}.part`;
      await (typeof from === 'string'
        ? copyFile(from, part)
        : Bun.write(part, from, { createPath: false }));
      await rename(part, at);
    },

    // Removes the files of the Volume with these names, when the folder is
    // attached. These are the files of an old filming after a new scan. The app
    // removes nothing else from the folder.
    async drop(volumeId: string, names: string[]) {
      const folder = await attached();
      if (folder === undefined || folder === null) return;
      await Promise.all(
        names.map(async (name) => {
          const at = join(folder, volumeId, name);
          // A copy that is on its way in stays. Only a stopped copy goes.
          if (name.endsWith('.part')) {
            const info = await stat(at).catch(() => null);
            if (info === null || Date.now() - info.mtimeMs < 60_000) return;
          }
          await rm(at, { force: true });
        })
      );
    },

    // The result is null when the folder has no facts or is not attached.
    async facts(volumeId: string) {
      const folder = await attached();
      if (folder === undefined || folder === null) return null;
      const file = Bun.file(join(folder, volumeId, FACTS));
      return (await file.exists()) ? await file.text() : null;
    },

    // The function writes a temporary file and then moves it in, as for an
    // Image.
    async keepFacts(volumeId: string, text: string) {
      const folder = await attached();
      if (folder === undefined || folder === null) return;
      const at = join(folder, volumeId, FACTS);
      await volumeDir(folder, volumeId);
      const part = `${at}.${crypto.randomUUID()}.part`;
      await Bun.write(part, text, { createPath: false });
      await rename(part, at);
    },

    // Removes the Images of the Volume from the folder. The facts stay, because
    // they are about the Volume and not about its Images. When the folder is
    // set and away, the function throws FolderAwayError and removes nothing.
    async forget(volumeId: string) {
      const folder = await attached();
      if (folder === undefined) return;
      if (folder === null) throw new FolderAwayError('offload folder away');
      const at = join(folder, volumeId);
      const names = await readdir(at).catch(() => []);
      await Promise.all(
        names
          .filter((n) => !n.startsWith(FACTS))
          .map(async (n) => {
            await rm(join(at, n), { recursive: true, force: true });
          })
      );
      await rmdir(at).catch(() => undefined);
    },

    // The folder does not change. When the folder is set and away, the function
    // throws FolderAwayError and copies nothing.
    async copyOut(volumeId: string, to: string) {
      const folder = await attached();
      if (folder === undefined) return;
      if (folder === null) throw new FolderAwayError('offload folder away');
      const dir = join(folder, volumeId);
      const all = await readdir(dir).catch(() => []);
      const names = all.filter((n) => n.endsWith('.jpg'));
      await mkdir(to, { recursive: true });
      // Each copy goes to a temporary file first and then moves in. Thus a
      // stopped copy never shows as an Image. All copies settle before the
      // function reports a failure. Thus no copy arrives after the report.
      const copies = await Promise.allSettled(
        names.map(async (name) => {
          const part = join(to, `${name}.${crypto.randomUUID()}.part`);
          try {
            await copyFile(join(dir, name), part);
            await rename(part, join(to, name));
          } catch (err) {
            await rm(part, { force: true }).catch(() => undefined);
            throw err;
          }
        })
      );
      const failed = copies.find((c) => c.status === 'rejected');
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- rethrown as caught
      if (failed !== undefined) throw failed.reason;
    }
  };
}
