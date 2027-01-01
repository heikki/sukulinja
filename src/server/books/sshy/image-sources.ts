// The Images of a Volume, from Astia or from SSHY (ADR-0051). Astia lists the
// Volumes. When Astia has no Images of a Volume, the app looks for the same
// book at SSHY, by its archival code or by its kind and years. The module gives an Astia that has these
// Volumes too. Thus the rest of the app shows, cites and exports them in the
// same way. A book at SSHY that Astia does not list is a Volume of its own.
//
// A Volume gets its Images from one source only. The first use of a Volume
// keeps its books at SSHY in the data folder (sshy.local.json), so the number
// of an Image never changes. When Astia digitizes the Volume later, the app
// tells it, and the Images from SSHY stay.

import { archiveAmong } from '@/server/books/astia/archives';
import { AstiaError } from '@/server/books/astia/astia';
import type { Astia, ImageSize, Volume } from '@/server/books/astia/astia';
import type { Parishes } from '@/server/books/astia/parishes';
import { keyedByStamp } from '@/server/common/by-stamp';
import {
  sshyBookOf,
  sshyFileId,
  sshyImageOf,
  sshyVolumeId
} from '@/shared/image-address';
import type { AtSshy } from '@/shared/types';

import { openLinks } from './links';
import type { NumberedImage, SshyLink } from './links';
import type { Login } from './login';
import { matchBooks, parishOf } from './matching';
import type { SshyBook } from './pages';
import { NO_LOGIN, SshyError } from './sshy';
import type { Sshy } from './sshy';
import { astiaHasBook, sshyVolume, unlistedBooks, wholeBook } from './unlisted';

const RETRY_MS = 60 * 1000;
const CHECK_MS = 7 * 24 * 60 * 60 * 1000;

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

function filesOf({ books }: SshyLink, size: ImageSize) {
  return books.flatMap(({ id, images }) =>
    images.map((image) => {
      const file = sshyFileId({ book: id, image });
      return size === 'full' ? file : `${file}${THUMB}`;
    })
  );
}

export function openImageSources(options: Options) {
  const { astia, sshy, login, parishes, root, numbered } = options;
  const links = openLinks(root);
  let changes = 0;
  // After a failure, the app asks SSHY for nothing until `until`, and throws
  // the same failure. Thus SSHY never holds up Astia for long. A new login ends
  // it.
  let down: { until: number; login: number; why: SshyError } | null = null;
  let asking: Promise<unknown> = Promise.resolve();
  const lists = keyedByStamp<string, Volume[]>();
  // The books at SSHY of each Volume that the lists found there.
  const found = new Map<
    string,
    { volume: Volume; books: SshyBook[]; archive: string }
  >();
  const keeping = new Map<string, Promise<SshyLink | null>>();

  function failure() {
    return down !== null &&
      Date.now() < down.until &&
      down.login === login.stamp()
      ? down.why
      : null;
  }

  // One question goes after the other. So one failure stops the questions that
  // wait.
  async function askSshy<T>(ask: () => Promise<T>) {
    const run = asking.then(async () => {
      const why = failure();
      if (why !== null) throw why;
      const stamp = login.stamp();
      try {
        return await ask();
      } catch (err) {
        if (err instanceof SshyError) {
          down = { until: Date.now() + RETRY_MS, login: stamp, why: err };
          // The lists that the app made without SSHY are out of date after it.
          changes += 1;
        }
        throw err;
      }
    });
    asking = run.catch(() => undefined);
    return await run;
  }

  // A different value while SSHY is down, so the lists come again after that.
  function refreshed() {
    return (
      astia.refreshed() +
      login.stamp() +
      changes +
      (failure() === null ? 0 : 0.5)
    );
  }

  // -------------------------------------------------------------- the lists

  // The books of the parish of the archive at SSHY. The result is empty when
  // the person gave no login, or when SSHY does not answer.
  async function parishBooksOf(archiveId: string) {
    if (failure() !== null || (await login.get()) === null) return [];
    const spellings = parishes
      .all()
      .flatMap((p) => (p.archiveId === archiveId ? p.spellings : []));
    const title = await astia.archiveTitle(archiveId);
    try {
      return await askSshy(async () => {
        const parish = parishOf({ title, spellings }, await sshy.parishes());
        return parish === null ? [] : await sshy.books(parish.id);
      });
    } catch (err) {
      if (err instanceof SshyError) return [];
      throw err;
    }
  }

  function atSshy(volume: Volume, sshyHas: AtSshy): Volume {
    return { ...volume, digitized: true, sshy: sshyHas };
  }

  // The Volumes that Astia does not list: the used ones, then the other books at
  // SSHY.
  function unlisted(
    archive: string,
    volumes: Volume[],
    kept: Map<string, SshyLink>,
    others: ReturnType<typeof unlistedBooks>
  ) {
    const used = [...kept].filter(([, link]) => link.archive === archive);
    for (const { volume, book } of others) {
      found.set(volume.id, { volume, books: [book], archive });
    }
    return [
      ...used.map(([id, { label, astiaHas }]) =>
        sshyVolume(id, label, astiaHas || astiaHasBook(volumes, label))
      ),
      ...others.map(({ volume }) => volume)
    ];
  }

  async function listVolumes(archiveId: string) {
    const [volumes, kept] = await Promise.all([
      astia.archiveVolumes(archiveId),
      links.all()
    ]);
    // Astia can digitize a Volume after the app read the list of the archive.
    const atAstia = await Promise.all(
      volumes.map(async (volume) => {
        if (volume.digitized || kept.get(volume.id)?.astiaHas === true) {
          return true;
        }
        return ((await astia.cachedImages(volume.id))?.length ?? 0) > 0;
      })
    );
    const books = await parishBooksOf(archiveId);
    // A book that is a used Volume of its own stays that Volume.
    const used = books.filter((b) => kept.has(sshyVolumeId(b.id)));
    const { matches, parted } = matchBooks(
      volumes.map((v, i) => ({ ...v, digitized: atAstia[i]! })),
      books
    );
    const taken = new Set([
      ...used,
      ...parted,
      ...[...matches.values()].flat()
    ]);
    const own = unlisted(archiveId, volumes, kept, [
      ...unlistedBooks(volumes, books, taken),
      ...parted.filter((b) => !used.includes(b)).map(wholeBook)
    ]);
    const listed = volumes.map((volume, i) => {
      const link = kept.get(volume.id);
      if (link !== undefined) {
        return atSshy(volume, {
          astiaHas: atAstia[i]!
        });
      }
      found.delete(volume.id);
      if (atAstia[i]!) return { ...volume, digitized: true };
      const same = matches.get(volume.id);
      if (same === undefined || same.some((b) => used.includes(b))) {
        return volume;
      }
      found.set(volume.id, { volume, books: same, archive: archiveId });
      return atSshy(volume, { astiaHas: false });
    });
    return [...listed, ...own];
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

  // The page numbers become Page pins of the Volume. A failure leaves them for
  // the next time that a person opens the Volume.
  async function saveNumbers(volumeId: string, link: SshyLink) {
    if (link.unsaved === undefined) return;
    await numbered({ id: volumeId, label: link.label }, link.unsaved);
    await links.save(volumeId, (now) => {
      const { unsaved: _, ...rest } = now ?? link;
      return rest;
    });
  }

  // The first use of the Volume. Astia can have Images of it now, and then the
  // app uses those. When Astia does not answer, the first use fails, because
  // the app never changes the source of a Volume later. Else the app keeps its
  // books at SSHY, and the page numbers from their indexes.
  async function firstUse(volumeId: string) {
    const at = await booksAt(volumeId);
    if (at === null) return null;
    const own = sshyBookOf(volumeId) !== null;
    if (!own && (await astia.imagesNow(volumeId)).length > 0) {
      await astia.refreshImages(volumeId);
      found.delete(volumeId);
      return null;
    }
    const indexes = await askSshy(
      async () =>
        await Promise.all(
          at.books.map(async ({ id }) => ({ id, index: await sshy.index(id) }))
        )
    );
    const made: SshyLink = {
      label: at.volume.label,
      books: indexes.map(({ id, index }) => ({
        id,
        images: index.map((p) => p.image)
      })),
      astiaHas: false,
      ...(own ? { archive: at.archive } : {}),
      asked: new Date().toISOString(),
      unsaved: indexes
        .flatMap(({ index }) => index)
        .map(({ pages }, i) => ({ image: i + 1, pages }))
        .filter(({ pages }) => pages.length > 0)
    };
    // Another process can keep the Volume first.
    const link = await links.save(volumeId, (now) => now ?? made);
    await saveNumbers(volumeId, link);
    return link;
  }

  // The kept books of a Volume. Callers that ask in the meantime share the
  // first use.
  async function linkOf(volumeId: string) {
    const link = await links.of(volumeId);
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
    const link = await links.of(volumeId);
    return link === undefined ? null : filesOf(link, 'full');
  }

  // The Images of a Volume that Astia does not list.
  async function ownImages(volumeId: string, size: ImageSize) {
    const link = await linkOf(volumeId);
    if (link !== null) return filesOf(link, size);
    throw (await login.get()) === null
      ? new SshyError('no login', NO_LOGIN)
      : new SshyError(`no book for ${volumeId}`);
  }

  const both: Astia = {
    ...astia,

    archiveVolumes,

    async volumeImages(volumeId, size = 'full') {
      const link = await links.of(volumeId);
      if (link !== undefined) return filesOf(link, size);
      if (sshyBookOf(volumeId) !== null) return await ownImages(volumeId, size);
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
      return found.has(volumeId) || sshyBookOf(volumeId) !== null
        ? null
        : await astia.cachedImages(volumeId);
    },

    // SSHY does not scan a book again under the same number.
    async peekImages(volumeId) {
      const files = await keptFiles(volumeId);
      if (files !== null) return files;
      if (sshyBookOf(volumeId) !== null) {
        return await ownImages(volumeId, 'full');
      }
      const now = await astia.peekImages(volumeId);
      if (now.length > 0) return now;
      // The first use can be in progress. Without its result, the Volume seems
      // to have a new scan with no Images.
      const link = await linkOf(volumeId);
      return link === null ? now : filesOf(link, 'full');
    },
    isGone: async (volumeId, fileId) =>
      sshyBookOf(volumeId) === null &&
      (await keptFiles(volumeId)) === null &&
      (await astia.isGone(volumeId, fileId)),
    async refreshImages(volumeId) {
      if (
        sshyBookOf(volumeId) === null &&
        (await keptFiles(volumeId)) === null
      ) {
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

  async function saveAnswer(
    volumeId: string,
    link: SshyLink,
    astiaHas: boolean
  ) {
    const asked = new Date().toISOString();
    await links.save(volumeId, (now) => ({
      ...(now ?? link),
      astiaHas,
      asked
    }));
    if (astiaHas !== link.astiaHas) changes += 1;
    return { astiaHas };
  }

  async function askAstia(volumeId: string, link: SshyLink) {
    const astiaHas = (await astia.imagesNow(volumeId)).length > 0;
    return await saveAnswer(volumeId, link, astiaHas);
  }

  // For a Volume that Astia did not list, its archival code in the list of the
  // archive tells. One question about the archive answers for all its Volumes.
  async function askArchive(archive: string, due: Array<[string, SshyLink]>) {
    const volumes = await astia.archiveVolumesNow(archive);
    for (const [volumeId, link] of due) {
      await saveAnswer(volumeId, link, astiaHasBook(volumes, link.label));
    }
  }

  return {
    astia: both,

    // Reads the lists of every parish, so they are ready when the person needs
    // them. The first lists from SSHY take a second for each parish.
    async warm() {
      await Promise.allSettled(parishes.archives().map(archiveVolumes));
    },

    // True after the first use of a Volume with Images from SSHY.
    uses: async (volumeId: string) => (await links.of(volumeId)) !== undefined,

    // Asks Astia now whether it has Images of a Volume that uses SSHY. When
    // Astia does not answer, the result is the last answer. It is also the last
    // answer for a Volume that Astia did not list, because that question is
    // slow. The result is null for a Volume that does not use SSHY.
    atSshy: async (volumeId: string): Promise<AtSshy | null> => {
      const link = await links.of(volumeId);
      if (link === undefined) return null;
      await saveNumbers(volumeId, link);
      if (link.archive !== undefined) return { astiaHas: link.astiaHas };
      try {
        return await askAstia(volumeId, link);
      } catch (err) {
        if (err instanceof AstiaError) return { astiaHas: link.astiaHas };
        throw err;
      }
    },

    // The same question for each Volume that the app did not ask about for a
    // week. The next check asks again about a Volume that Astia gave no answer
    // for.
    async checkAstia() {
      const due = [...(await links.all())].filter(
        ([, link]) =>
          !link.astiaHas && Date.now() - Date.parse(link.asked) >= CHECK_MS
      );
      const byArchive = Map.groupBy(due, ([, link]) => link.archive ?? null);
      const questions = [...byArchive].flatMap(([archive, of]) =>
        archive === null
          ? of.map(
              ([id, link]) =>
                async () =>
                  void (await askAstia(id, link))
            )
          : [
              async () => {
                await askArchive(archive, of);
              }
            ]
      );
      for (const ask of questions) {
        try {
          await ask();
        } catch (err) {
          if (!(err instanceof AstiaError)) throw err;
        }
      }
    }
  };
}

export type ImageSources = ReturnType<typeof openImageSources>;
