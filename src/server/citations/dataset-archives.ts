// The parish archives of the church books of a dataset (ADR-0016). First come
// the archives of the parishes of its Church-book references, the most cited
// first. Then come the archives that hold the Volumes of its Citations of
// Images. The module finds those among the archives of every parish. A Link
// names its archive from this list. A Volume can be cited only from an archive
// in this list.

import { archiveAmong } from './astia/archives';
import { AstiaError } from './astia/astia';
import type { Astia } from './astia/astia';
import type { Parishes } from './astia/parishes';

// The church-book data of the Citations of a dataset.
export interface CitedBooks {
  // The parish of each Church-book reference, as read.
  parishes: Array<string | null>;
  // The Volume of each Citation of an Image.
  volumes: string[];
}

export function openDatasetArchives(astia: Astia, parishes: Parishes) {
  // The archive that holds a Volume, from the parishes at the time of the
  // search. The module does not keep a failure.
  const holders = new Map<string, Promise<string | null>>();
  let holdersAt = parishes.stamp();

  function holderOf(volumeId: string, among: string[]) {
    if (parishes.stamp() !== holdersAt) {
      holders.clear();
      holdersAt = parishes.stamp();
    }
    let hit = holders.get(volumeId);
    if (hit === undefined) {
      hit = archiveAmong(astia, volumeId, among);
      holders.set(volumeId, hit);
      hit.catch(() => holders.delete(volumeId));
    }
    return hit;
  }

  // The archive of a Volume, when the ranked archives do not hold it. The
  // result is null when they hold it, or when no archive is found for it now.
  async function otherHolder(volumeId: string, ranked: string[]) {
    try {
      if ((await archiveAmong(astia, volumeId, ranked)) !== null) return null;
      const others = parishes.archives().filter((a) => !ranked.includes(a));
      return await holderOf(volumeId, others);
    } catch (err) {
      if (err instanceof AstiaError) return null;
      throw err;
    }
  }

  return async function archivesOf(cited: CitedBooks) {
    const ranked = parishes.ranked(cited.parishes);
    const { volumes } = cited;
    const found = await Promise.all(
      [...new Set(volumes)].map(async (v) => await otherHolder(v, ranked))
    );
    const more = found.filter((a) => a !== null);
    return [...ranked, ...new Set(more)];
  };
}

export type DatasetArchives = ReturnType<typeof openDatasetArchives>;
