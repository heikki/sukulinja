// Test support: an Astia that answers from the archives of the test. Thus
// resolution and the Scan viewer run without network requests. The test writes
// the Volume labels as Astia does, and the code reads them as real labels.

import { AstiaError, NoImageError, volumeOf } from './astia';
import type { Astia, ImageSize } from './astia';

export interface MemoryVolume {
  id: string;
  label: string;
  images: number;
  // The default is true.
  digitized?: boolean;
}

export interface MemoryArchive {
  title?: string;
  volumes: MemoryVolume[];
}

export type MemoryAstia = Astia & {
  // The requests, in order: "volumes <archive>", "volumes now <archive>", "images <volume>", "peek
  // <volume>", "now <volume>", "refresh <volume>", "title <archive>", "bytes <file>", "list
  // <letter>".
  asked: string[];
  // It now has `images` Images with new file ids, and no Images with the old
  // ids. Its list stays the same until a refresh, as a cached list would.
  rescan: (volumeId: string, images: number) => void;
};

// The file id of an Image: `<volume>-f<n>` for full size, `<volume>-t<n>` for a
// thumbnail. After a new scan, the filming number is between them
// (`<volume>-2-f<n>`).
export function fileId(
  volumeId: string,
  image: number,
  size: ImageSize,
  filming = 1
) {
  const kind = size === 'full' ? 'f' : 't';
  const of = filming === 1 ? volumeId : `${volumeId}-${filming}`;
  return `${of}-${kind}${image}`;
}

interface Filming {
  filming: number;
  images: number;
}

function filmingIds(volumeId: string, { filming, images }: Filming) {
  return (['full', 'thumb'] as const).flatMap((size) =>
    Array.from({ length: images }, (_, i) =>
      fileId(volumeId, i + 1, size, filming)
    )
  );
}

export interface MemoryOptions {
  // Every request fails with an AstiaError, as when Astia is not available.
  down?: boolean;
  // The content of every Image file. The default is the first two bytes of a
  // JPEG. That is enough for the code that reads them, but not for a page that
  // shows them.
  image?: Uint8Array;
}

// A request for an archive or a Volume that the test did not give is a mistake
// in the test. It throws a plain Error.
export function memoryAstia(
  archives: Record<string, MemoryArchive>,
  { down = false, image = new Uint8Array([0xff, 0xd8]) }: MemoryOptions = {}
): MemoryAstia {
  const asked: string[] = [];

  function ask(what: string) {
    asked.push(what);
    if (down) throw new AstiaError(`Astia is down: ${what}`);
  }

  const volumes = new Map(
    Object.values(archives).flatMap((a) => a.volumes.map((v) => [v.id, v]))
  );
  // The filming of each Volume in Astia, and the filming that its list gives.
  const held = new Map<string, Filming>();
  const listed = new Map<string, Filming>();
  let refreshes = 0;
  const peekedAt = new Set<string>();

  function first(volumeId: string) {
    return { filming: 1, images: volume(volumeId).images };
  }

  function archive(id: string) {
    const found = archives[id];
    if (found === undefined) throw new Error(`no archive ${id} in this Astia`);
    return found;
  }

  function volume(id: string) {
    const found = volumes.get(id);
    if (found === undefined) throw new Error(`no volume ${id} in this Astia`);
    return found;
  }

  function volumesOf(archiveId: string) {
    return archive(archiveId).volumes.map((v) =>
      volumeOf({
        id: v.id,
        level: 'file',
        label: v.label,
        digitized: v.digitized ?? true
      })
    );
  }

  return {
    asked,

    rescan(volumeId, images) {
      const now = held.get(volumeId) ?? first(volumeId);
      listed.set(volumeId, listed.get(volumeId) ?? now);
      held.set(volumeId, { filming: now.filming + 1, images });
    },

    async archiveVolumes(archiveId) {
      ask(`volumes ${archiveId}`);
      return await Promise.resolve(volumesOf(archiveId));
    },

    async archiveVolumesNow(archiveId) {
      ask(`volumes now ${archiveId}`);
      return await Promise.resolve(volumesOf(archiveId));
    },

    async volumeImages(volumeId, size = 'full') {
      ask(`images ${volumeId}`);
      const { filming, images } = listed.get(volumeId) ?? first(volumeId);
      return await Promise.resolve(
        Array.from({ length: images }, (_, i) =>
          fileId(volumeId, i + 1, size, filming)
        )
      );
    },

    async cachedImages(volumeId) {
      const { filming, images } = listed.get(volumeId) ?? first(volumeId);
      return await Promise.resolve(
        Array.from({ length: images }, (_, i) =>
          fileId(volumeId, i + 1, 'full', filming)
        )
      );
    },

    async peekImages(volumeId) {
      ask(`peek ${volumeId}`);
      peekedAt.add(volumeId);
      const { filming, images } = held.get(volumeId) ?? first(volumeId);
      return await Promise.resolve(
        Array.from({ length: images }, (_, i) =>
          fileId(volumeId, i + 1, 'full', filming)
        )
      );
    },

    async imagesNow(volumeId) {
      ask(`now ${volumeId}`);
      const { filming, images } = held.get(volumeId) ?? first(volumeId);
      return await Promise.resolve(
        Array.from({ length: images }, (_, i) =>
          fileId(volumeId, i + 1, 'full', filming)
        )
      );
    },

    async refreshImages(volumeId) {
      ask(`refresh ${volumeId}`);
      listed.set(volumeId, held.get(volumeId) ?? first(volumeId));
      peekedAt.delete(volumeId);
      refreshes += 1;
      await Promise.resolve();
    },

    refreshed: () => refreshes,

    async isGone(volumeId, id) {
      if (!peekedAt.has(volumeId)) return await Promise.resolve(false);
      const now = held.get(volumeId) ?? first(volumeId);
      return !filmingIds(volumeId, now).includes(id);
    },

    async archiveTitle(archiveId) {
      // As over HTTP, a title that Astia cannot give is null.
      asked.push(`title ${archiveId}`);
      return await Promise.resolve(
        down ? null : (archives[archiveId]?.title ?? null)
      );
    },

    async archivesByLetter(letter) {
      ask(`list ${letter}`);
      return await Promise.resolve(
        Object.entries(archives).flatMap(([id, { title }]) =>
          title?.toLowerCase().startsWith(letter) === true
            ? [{ id, title }]
            : []
        )
      );
    },

    async imageBytes(volumeId, id) {
      ask(`bytes ${id}`);
      const now = held.get(volumeId) ?? first(volumeId);
      if (!filmingIds(volumeId, now).includes(id)) {
        throw new NoImageError(`no image ${id}`);
      }
      return await Promise.resolve(image);
    }
  };
}
