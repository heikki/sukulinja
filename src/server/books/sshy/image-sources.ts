// The Images of a Volume, from Astia or from SSHY (ADR-0051). Astia lists the
// Volumes. When Astia has no Images of a Volume, the app looks for the same
// book at SSHY, by its archival code. The module gives an Astia that has these
// Volumes too. Thus the rest of the app shows, cites and exports them in the
// same way.
//
// A Volume gets its Images from one source only. The first use of a Volume
// keeps its books at SSHY in the data folder (sshy.local.json), so the number
// of an Image never changes. When Astia digitizes the Volume later, the app
// tells it, and the Images from SSHY stay.

import { join } from 'node:path';

import { archiveAmong } from '@/server/books/astia/archives';
import { AstiaError } from '@/server/books/astia/astia';
import type { Astia, ImageSize, Volume } from '@/server/books/astia/astia';
import type { Parishes } from '@/server/books/astia/parishes';
import { keyedByStamp } from '@/server/common/by-stamp';
import { writeJson } from '@/server/common/json-file';
import { sshyFileId, sshyImageOf } from '@/shared/image-address';
import { trusted } from '@/shared/trusted';
import type { AtSshy } from '@/shared/types';

import type { Login } from './login';
import { booksOfVolume, parishOf } from './matching';
import type { SshyBook } from './pages';
import { SshyError } from './sshy';
import type { Sshy } from './sshy';

const RETRY_MS = 5 * 60 * 1000;
const CHECK_MS = 7 * 24 * 60 * 60 * 1000;

// The books at SSHY of one Volume, one after the other. `images` has the Image
// numbers of each book there.
interface Kept {
  label: string;
  books: Array<{ id: string; images: number[] }>;
  astiaHas: boolean;
  // The time when the app last asked Astia for Images of the Volume (ISO).
  asked: string;
}

// The number of each Image is its number in the Volume.
export interface NumberedImage {
  image: number;
  pages: number[];
}

interface Options {
  astia: Astia;
  sshy: Sshy;
  login: Login;
  parishes: Parishes;
  // The data folder.
  root: string;
  // Saves the page numbers that the index of SSHY gives.
  numbered: (
    volume: { id: string; label: string },
    readings: NumberedImage[]
  ) => Promise<void>;
}

const THUMB = '-thumb';

// The full-size file of a thumbnail id. The result is null for a file id of
// Astia. SSHY has no thumbnails, so Storage makes them from the full Image.
export function sshyThumbOf(fileId: string) {
  const full = fileId.endsWith(THUMB) ? fileId.slice(0, -THUMB.length) : null;
  return full === null || sshyImageOf(full) === null ? null : full;
}

function filesOf({ books }: Kept, size: ImageSize) {
  return books.flatMap(({ id, images }) =>
    images.map((image) => {
      const file = sshyFileId({ book: id, image });
      return size === 'full' ? file : `${file}${THUMB}`;
    })
  );
}

export function openImageSources(options: Options) {
  const { astia, sshy, login, parishes, root, numbered } = options;
  const file = join(root, 'sshy.local.json');
  let kept: Promise<Map<string, Kept>> | null = null;
  let saving: Promise<void> = Promise.resolve();
  let changes = 0;
  // After a failure, the lists come without SSHY until this time. Thus SSHY
  // never holds up the lists of Astia for long.
  let downUntil = 0;
  const lists = keyedByStamp<string, Volume[]>();
  // The books at SSHY of each Volume that the lists found there.
  const found = new Map<string, { volume: Volume; books: SshyBook[] }>();
  const keeping = new Map<string, Promise<Kept | null>>();

  async function readKept() {
    const read = trusted<{ volumes?: Record<string, Kept> } | null>(
      await Bun.file(file)
        .json()
        .catch(() => null)
    );
    return new Map(Object.entries(read?.volumes ?? {}));
  }

  async function keptVolumes() {
    kept ??= readKept();
    return await kept;
  }

  // One write goes after the other.
  async function keep(volumeId: string, value: Kept) {
    const volumes = await keptVolumes();
    volumes.set(volumeId, value);
    saving = saving
      .catch(() => undefined)
      .then(async () => {
        await writeJson(file, { volumes: Object.fromEntries(volumes) });
      });
    await saving;
  }

  function isDown() {
    return Date.now() < downUntil;
  }

  // A different value while SSHY is down, so the lists come again after that.
  function refreshed() {
    return astia.refreshed() + login.stamp() + changes + (isDown() ? 0.5 : 0);
  }

  // -------------------------------------------------------------- the lists

  // The books of the parish of the archive at SSHY. The result is empty when
  // the person gave no login, or when SSHY does not answer.
  async function parishBooksOf(archiveId: string) {
    if (isDown() || (await login.get()) === null) return [];
    try {
      const spellings = parishes
        .all()
        .flatMap((p) => (p.archiveId === archiveId ? p.spellings : []));
      const title = await astia.archiveTitle(archiveId);
      const parish = parishOf({ title, spellings }, await sshy.parishes());
      return parish === null ? [] : await sshy.books(parish.id);
    } catch (err) {
      if (!(err instanceof SshyError)) throw err;
      downUntil = Date.now() + RETRY_MS;
      return [];
    }
  }

  function atSshy(volume: Volume, sshyHas: AtSshy): Volume {
    return { ...volume, digitized: true, sshy: sshyHas };
  }

  async function listVolumes(archiveId: string) {
    const volumes = await astia.archiveVolumes(archiveId);
    if (volumes.every((v) => v.digitized)) return volumes;
    const [links, books] = await Promise.all([
      keptVolumes(),
      parishBooksOf(archiveId)
    ]);
    return await Promise.all(
      volumes.map(async (volume) => {
        if (volume.digitized) return volume;
        const link = links.get(volume.id);
        if (link !== undefined) {
          return atSshy(volume, { astiaHas: link.astiaHas });
        }
        // Astia digitized it after the app read the list of the archive.
        const now = await astia.cachedImages(volume.id);
        if (now !== null && now.length > 0) {
          return { ...volume, digitized: true };
        }
        const same = booksOfVolume(volume, books);
        if (same.length === 0) return volume;
        found.set(volume.id, { volume, books: same });
        return atSshy(volume, { astiaHas: false });
      })
    );
  }

  async function archiveVolumes(archiveId: string) {
    const stamp = `${refreshed()} ${parishes.stamp()}`;
    return await lists.get(
      archiveId,
      stamp,
      async () => await listVolumes(archiveId)
    );
  }

  // ---------------------------------------------------- the Images of one

  async function booksAt(volumeId: string) {
    if ((await login.get()) === null) return null;
    if (!found.has(volumeId)) {
      await archiveAmong({ archiveVolumes }, volumeId, parishes.archives());
    }
    return found.get(volumeId) ?? null;
  }

  // The Images that Astia has now. A failure of Astia counts as none, because
  // the app asks again each time that a person opens the Volume.
  async function astiaImagesNow(volumeId: string) {
    try {
      return (await astia.imagesNow(volumeId)).length;
    } catch (err) {
      if (err instanceof AstiaError) return 0;
      throw err;
    }
  }

  // The first use of the Volume. Astia can have Images of it now, and then the
  // app uses those. Else the app keeps its books at SSHY, and the page numbers
  // from their indexes.
  async function firstUse(volumeId: string) {
    const at = await booksAt(volumeId);
    if (at === null) return null;
    if ((await astiaImagesNow(volumeId)) > 0) {
      await astia.refreshImages(volumeId);
      return null;
    }
    const indexes = await Promise.all(
      at.books.map(async ({ id }) => ({ id, index: await sshy.index(id) }))
    );
    const { label } = at.volume;
    const link: Kept = {
      label,
      books: indexes.map(({ id, index }) => ({
        id,
        images: index.map((p) => p.image)
      })),
      astiaHas: false,
      asked: new Date().toISOString()
    };
    await keep(volumeId, link);
    const readings = indexes
      .flatMap(({ index }) => index)
      .map(({ pages }, i) => ({ image: i + 1, pages }))
      .filter(({ pages }) => pages.length > 0);
    await numbered({ id: volumeId, label }, readings);
    return link;
  }

  // The kept books of a Volume. Callers that ask in the meantime share the
  // first use.
  async function linkOf(volumeId: string) {
    const link = (await keptVolumes()).get(volumeId);
    if (link !== undefined) return link;
    let hit = keeping.get(volumeId);
    if (hit === undefined) {
      hit = firstUse(volumeId).finally(() => {
        keeping.delete(volumeId);
      });
      keeping.set(volumeId, hit);
    }
    return await hit;
  }

  async function keptFiles(volumeId: string) {
    const link = (await keptVolumes()).get(volumeId);
    return link === undefined ? null : filesOf(link, 'full');
  }

  const both: Astia = {
    ...astia,

    archiveVolumes,

    async volumeImages(volumeId, size = 'full') {
      const link = (await keptVolumes()).get(volumeId);
      if (link !== undefined) return filesOf(link, size);
      const files = await astia.volumeImages(volumeId, size);
      if (files.length > 0) return files;
      const made = await linkOf(volumeId);
      return made === null
        ? await astia.volumeImages(volumeId, size)
        : filesOf(made, size);
    },

    // The list of a Volume before its first use is not known.
    async cachedImages(volumeId) {
      const files = await keptFiles(volumeId);
      if (files !== null) return files;
      return found.has(volumeId) ? null : await astia.cachedImages(volumeId);
    },

    // SSHY does not scan a book again under the same number.
    peekImages: async (volumeId) =>
      (await keptFiles(volumeId)) ?? (await astia.peekImages(volumeId)),
    isGone: async (volumeId, fileId) =>
      (await keptFiles(volumeId)) === null &&
      (await astia.isGone(volumeId, fileId)),
    async refreshImages(volumeId) {
      if ((await keptFiles(volumeId)) === null) {
        await astia.refreshImages(volumeId);
      }
    },

    refreshed,

    async imageBytes(volumeId, fileId) {
      const at = sshyImageOf(fileId);
      return at === null
        ? await astia.imageBytes(volumeId, fileId)
        : await sshy.imageBytes(at.book, at.image);
    }
  };

  // -------------------------------------------------- the notice of Astia

  async function askAstia(volumeId: string, link: Kept) {
    const astiaHas = (await astia.imagesNow(volumeId)).length > 0;
    await keep(volumeId, {
      ...link,
      astiaHas,
      asked: new Date().toISOString()
    });
    if (astiaHas !== link.astiaHas) changes += 1;
    return { astiaHas };
  }

  return {
    astia: both,

    // True after the first use of a Volume with Images from SSHY.
    uses: async (volumeId: string) => (await keptVolumes()).has(volumeId),

    // Asks Astia now whether it has Images of a Volume that uses SSHY. When
    // Astia does not answer, the result is the last answer. The result is null
    // for a Volume that does not use SSHY.
    atSshy: async (volumeId: string): Promise<AtSshy | null> => {
      const link = (await keptVolumes()).get(volumeId);
      if (link === undefined) return null;
      try {
        return await askAstia(volumeId, link);
      } catch (err) {
        if (err instanceof AstiaError) return { astiaHas: link.astiaHas };
        throw err;
      }
    },

    // The same question for each Volume that the app did not ask about for a
    // week. It stops at the first failure of Astia, and a later check goes on.
    async checkAstia() {
      for (const [volumeId, link] of await keptVolumes()) {
        const age = Date.now() - Date.parse(link.asked);
        if (link.astiaHas || age < CHECK_MS) continue;
        try {
          await askAstia(volumeId, link);
        } catch (err) {
          if (err instanceof AstiaError) return;
          throw err;
        }
      }
    }
  };
}

export type ImageSources = ReturnType<typeof openImageSources>;
