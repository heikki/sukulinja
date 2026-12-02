// The parish archives of the Citations of a dataset, with their Astia titles.
// They are the archives of its church books, the archives that an entry can be
// cited from, and the archive of a Volume. The archive of a Volume names a Link
// and the source of the Volume.

import type { ChurchBookArchive, Link } from '@/common/types';

import type { Images } from './images';

interface CitedBook {
  book: { parish: string | null } | null;
  stored: { volumeId: string } | null;
}

export function citedArchives(images: Images, everyCited: () => CitedBook[]) {
  // The parish archives of the church books of the dataset. They are the
  // archives of the reference parishes, and the archives that hold the Volumes
  // of its Citations of Images.
  async function archives() {
    const all = everyCited();
    return await images.archivesOf({
      parishes: all.map((c) => c.book?.parish ?? null),
      volumes: all.flatMap((c) =>
        c.stored === null ? [] : [c.stored.volumeId]
      )
    });
  }

  async function churchBookArchives(): Promise<ChurchBookArchive[]> {
    return await Promise.all(
      (await archives()).map(async (archiveId) => ({
        archiveId,
        title: (await images.titleOf(archiveId)) ?? archiveId
      }))
    );
  }

  // The archives of the dataset, then the archives of every other parish. An
  // entry can be cited from these, so a tree can get its first Citation in a
  // parish.
  async function citableArchives() {
    const own = await archives();
    const others = images.parishArchives().filter((a) => !own.includes(a));
    return [...own, ...others];
  }

  // The result is null when none of them holds it, or when Astia does not
  // answer.
  async function volumeArchive(volumeId: string) {
    return await images.archiveTitleOf(volumeId, await citableArchives());
  }

  async function withArchive(link: Link): Promise<Link> {
    const archive = await images.archiveTitleOf(
      link.volumeId,
      await archives()
    );
    return archive === null ? link : { ...link, archive };
  }

  return {
    archives,
    churchBookArchives,
    citableArchives,
    volumeArchive,
    withArchive
  };
}
