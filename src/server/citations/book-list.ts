// The Book list of a dataset: the church books of the dataset, in one view. It
// has every Volume that its Citations link into, and the Volumes that a person
// added by hand (`listed_books`). Each Volume has its archive. The disk files,
// the download and the page numbers of a Volume belong to the install, and all
// datasets share them. Only the list of Volumes belongs to the dataset.

import type { Database } from 'bun:sqlite';

import type {
  ChurchBookArchive,
  ChurchBookVolume,
  ListedBook
} from '@/common/types';

import { Refusal } from '../operations';

interface Sources {
  // The Volumes of the parish archive in the Astia order, with the part of each
  // on disk. With `keep`, only the Volumes that `keep` accepts.
  books: (
    archiveId: string,
    keep?: (volumeId: string) => boolean
  ) => Promise<ChurchBookVolume[]>;
  // The Astia title of the archive, or null when Astia does not give it.
  titleOf: (archiveId: string) => Promise<string | null>;
  // The archives with church books of the dataset. The most cited archive is
  // first.
  archives: () => Promise<ChurchBookArchive[]>;
  // The number of Citations of the dataset that link into each Volume of the
  // archive, by Volume id. A Volume with no Citations is not in the result.
  countInArchive: (archiveId: string) => Promise<Record<string, number>>;
  // The stamp changes with the dataset or with the resolution of its
  // references.
  stamp: () => Promise<string>;
  // The Volume with the current data of Storage.
  storedNow: (volume: ChurchBookVolume) => Promise<ChurchBookVolume>;
}

export function openBookList(db: Database, sources: Sources) {
  const addedRows = db.prepare<{ volumeId: string; archiveId: string }, []>(
    'SELECT volume_id AS volumeId, archive_id AS archiveId FROM listed_books'
  );
  const addedOne = db.prepare<{ archiveId: string }, [string]>(
    'SELECT archive_id AS archiveId FROM listed_books WHERE volume_id = ?'
  );
  const insert = db.prepare<unknown, [string, string]>(
    'INSERT OR IGNORE INTO listed_books (volume_id, archive_id) VALUES (?, ?)'
  );
  const remove = db.prepare<unknown, [string]>(
    'DELETE FROM listed_books WHERE volume_id = ?'
  );

  // The archives of the Volumes on the list. The archives of the dataset come
  // first, the most cited first. Then come the archives of the added Volumes
  // only, with their Astia titles.
  async function archivesOfList(added: Array<{ archiveId: string }>) {
    const own = await sources.archives();
    const ids = new Set(own.map((a) => a.archiveId));
    const more = [...new Set(added.map((a) => a.archiveId))].filter(
      (id) => !ids.has(id)
    );
    const others = await Promise.all(
      more.map(async (archiveId) => ({
        archiveId,
        title: (await sources.titleOf(archiveId)) ?? archiveId
      }))
    );
    return [...own, ...others];
  }

  async function listIn(
    archive: ChurchBookArchive,
    added: Set<string>
  ): Promise<ListedBook[]> {
    const counts = await sources.countInArchive(archive.archiveId);
    const volumes = await sources.books(
      archive.archiveId,
      (id) => (counts[id] ?? 0) > 0 || added.has(id)
    );
    return volumes.map((v) => ({
      ...v,
      archiveId: archive.archiveId,
      archive: archive.title,
      cited: counts[v.id] ?? 0,
      added: added.has(v.id)
    }));
  }

  async function listAnew() {
    const added = addedRows.all();
    const ids = new Set(added.map((a) => a.volumeId));
    const archives = await archivesOfList(added);
    const lists = await Promise.all(archives.map((a) => listIn(a, ids)));
    return lists.flat();
  }

  // The last list. The module makes it again only after the dataset or the
  // resolution of its references changes. It reads the Storage data of each
  // Volume again each time.
  let kept: { stamp: string; list: Promise<ListedBook[]> } | null = null;

  const list = {
    // The Book list: its archives in order, and the Volumes of each in the
    // Astia order. The function throws AstiaError when Astia does not answer.
    async all(): Promise<ListedBook[]> {
      const stamp = await sources.stamp();
      if (kept?.stamp !== stamp) {
        const entry = { stamp, list: listAnew() };
        kept = entry;
        // The module does not keep a failure, because Astia comes back.
        entry.list.catch(() => {
          if (kept === entry) kept = null;
        });
      }
      const books = await kept.list;
      return await Promise.all(
        books.map(async (b) => ({ ...b, ...(await sources.storedNow(b)) }))
      );
    },

    // Adds a Volume of the archive to the list. The answer is 400 when the
    // archive has no such Volume.
    async add(volumeId: string, archiveId: string) {
      const volumes = await sources.books(archiveId);
      if (!volumes.some((v) => v.id === volumeId)) {
        throw new Refusal(
          400,
          "That Volume isn't in this parish's church books."
        );
      }
      insert.run(volumeId, archiveId);
    },

    // Removes an added Volume from the list. The answer is 409 for a Volume
    // that Citations of the dataset link into, and that Volume stays. The
    // answer is 404 for a Volume that a person did not add.
    async remove(volumeId: string) {
      const row = addedOne.get(volumeId);
      if (row === null) {
        throw new Refusal(404, "That book wasn't added to the list.");
      }
      const counts = await sources.countInArchive(row.archiveId);
      if ((counts[volumeId] ?? 0) > 0) {
        throw new Refusal(
          409,
          'Citations here cite that book, so it stays on the list.'
        );
      }
      remove.run(volumeId);
    }
  };
  return list;
}

export type BookList = ReturnType<typeof openBookList>;
