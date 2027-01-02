// The Volumes that use SSHY, with their books there, in the data folder
// (sshy.local.json). The first use of a Volume keeps them, so the number of an
// Image never changes. More than one process can use the file. So each save
// takes a lock and reads the file again.

import { join } from 'node:path';

import { byStamp } from '@/server/common/by-stamp';
import { withLock } from '@/server/common/file-lock';
import { fileStamp, readIfThere, writeJson } from '@/server/common/json-file';

// The number of each Image is its number in the Volume.
export interface NumberedImage {
  image: number;
  pages: number[];
}

// The books at SSHY of one Volume, one after the other. `images` has the Image
// numbers of each book there.
export interface SshyLink {
  label: string;
  books: Array<{ id: string; images: number[] }>;
  astiaHas: boolean;
  // The archive of a Volume that Astia does not list. The list of the archive
  // has the Volume also while SSHY does not answer.
  archive?: string;
  // The time when the app last asked Astia for Images of the Volume (ISO).
  asked: string;
  // The page numbers from the indexes, until the app saves them as Page pins.
  unsaved?: NumberedImage[];
}

export function openLinks(root: string) {
  const path = join(root, 'sshy.local.json');
  const lock = join(root, 'sshy.lock');
  const kept = byStamp<Map<string, SshyLink>>();

  async function read() {
    const file = await readIfThere<{ volumes?: Record<string, SshyLink> }>(
      path
    );
    return new Map(Object.entries(file?.volumes ?? {}));
  }

  async function all() {
    return await kept.get(await fileStamp(path), read);
  }

  async function write(volumes: Map<string, SshyLink>) {
    await writeJson(path, { volumes: Object.fromEntries(volumes) });
    kept.forget();
  }

  return {
    all,
    of: async (volumeId: string) => (await all()).get(volumeId),
    // Keeps the first link of a Volume, and gives the kept one. The result is
    // null when another Volume has one of the books.
    async add(volumeId: string, link: SshyLink) {
      return await withLock(lock, async () => {
        const volumes = await read();
        const had = volumes.get(volumeId);
        if (had !== undefined) return had;
        const ids = new Set(link.books.map((b) => b.id));
        const taken = [...volumes.values()].some((other) =>
          other.books.some((b) => ids.has(b.id))
        );
        if (taken) return null;
        await write(volumes.set(volumeId, link));
        return link;
      });
    },
    // `change` gets the kept link, or undefined, and gives the new one.
    async save(
      volumeId: string,
      change: (link: SshyLink | undefined) => SshyLink
    ) {
      return await withLock(lock, async () => {
        const volumes = await read();
        const link = change(volumes.get(volumeId));
        volumes.set(volumeId, link);
        await write(volumes);
        return link;
      });
    }
  };
}
