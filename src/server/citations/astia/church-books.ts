// The church books that the app can list without a citation: the Volumes of a
// parish archive, and every Volume with files on this computer. Each Volume has
// its data from Storage.

import type { ChurchBookVolume } from '@/common/types';

import type { StorageVolumes, Stored } from '../storage';
import type { Astia, Volume } from './astia';

interface Sources {
  astia: Astia;
  storage: Pick<StorageVolumes, 'of' | 'here'>;
}

type Described = Pick<Volume, 'id' | 'label' | 'kind' | 'years' | 'digitized'>;

// A Volume with files on this computer, with the id and the title of its
// archive. These are null when no parish of the install has the Volume.
export type HereBook = ChurchBookVolume & {
  archiveId: string | null;
  archive: string | null;
};

// The Volume as Astia describes it, with the part on disk, its download, and
// the next steps of Storage.
function bookOf(
  v: Described,
  { onDisk, download, offloaded, next }: Stored
): ChurchBookVolume {
  return {
    id: v.id,
    label: v.label,
    kind: v.kind,
    years: v.years,
    digitized: v.digitized,
    onDisk,
    download,
    offloaded,
    next
  };
}

// The Volume with the current data of Storage.
export async function storedNow(
  sources: Pick<Sources, 'storage'>,
  book: ChurchBookVolume
): Promise<ChurchBookVolume> {
  return bookOf(book, await sources.storage.of(book.id, book.digitized));
}

// The Volumes of the parish archive in the Astia order. With `keep`, only the
// Volumes that `keep` accepts. Thus Storage gets no question about the others.
export async function parishBooks(
  sources: Sources,
  archiveId: string,
  keep: (volumeId: string) => boolean = () => true
): Promise<ChurchBookVolume[]> {
  const volumes = await sources.astia.archiveVolumes(archiveId);
  return await Promise.all(
    volumes
      .filter((v) => keep(v.id))
      .map(async (v) => bookOf(v, await sources.storage.of(v.id, v.digitized)))
  );
}

// Every Volume with files on this computer: Images in Storage, or a download in
// this run. The Volumes in the parishes of the install come first, in the order
// of the parishes and of Astia, with their Astia names. Any other Volume has
// only its id. When Astia is not available for a parish, its Volumes have no
// names.
export async function installBooks(
  sources: Sources,
  parishes: string[]
): Promise<HereBook[]> {
  const { astia, storage } = sources;
  async function installed(v: Described) {
    return bookOf(v, await storage.of(v.id, v.digitized));
  }
  const here = new Set(await storage.here());
  const named = await Promise.all(
    parishes.map(async (archiveId) => {
      const volumes = await astia.archiveVolumes(archiveId).catch(() => []);
      const kept = volumes.filter((v) => here.has(v.id));
      if (kept.length === 0) return [];
      const archive = (await astia.archiveTitle(archiveId)) ?? archiveId;
      return kept.map((v) => ({ v, archiveId, archive }));
    })
  );
  const seen = new Set<string>();
  const books = named.flat().filter(({ v }) => {
    if (seen.has(v.id)) return false;
    seen.add(v.id);
    return true;
  });
  const unnamed = [...here].filter((id) => !seen.has(id)).toSorted();
  return await Promise.all([
    ...books.map(async ({ v, archiveId, archive }) => ({
      ...(await installed(v)),
      archiveId,
      archive
    })),
    ...unnamed.map(async (id) => ({
      ...(await installed({
        id,
        label: id,
        kind: null,
        years: null,
        digitized: true
      })),
      archiveId: null,
      archive: null
    }))
  ]);
}
