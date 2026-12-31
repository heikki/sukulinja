import type { ChurchBookVolume } from '@/shared/types';

import type { Astia, Volume } from './astia/astia';
import type { StorageVolumes, Stored } from './storage';

interface Sources {
  astia: Astia;
  storage: Pick<StorageVolumes, 'of' | 'here'>;
}

type Described = Pick<
  Volume,
  'id' | 'label' | 'kind' | 'years' | 'digitized' | 'sshy'
>;

// A Volume with files on this computer, with the id and the title of its
// archive. These are null when no parish of the install has the Volume.
export type HereBook = ChurchBookVolume & {
  archiveId: string | null;
  archive: string | null;
};

// The app downloads whole Volumes only from Astia. From SSHY, it gets only the
// Images that a person opens.
function downloads(v: Pick<Volume, 'digitized' | 'sshy'>) {
  return v.digitized && v.sshy === null;
}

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
    sshy: v.sshy,
    onDisk,
    download,
    offloaded,
    next
  };
}

export async function storedNow(
  sources: Pick<Sources, 'storage'>,
  book: ChurchBookVolume
): Promise<ChurchBookVolume> {
  return bookOf(book, await sources.storage.of(book.id, downloads(book)));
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
      .map(async (v) => bookOf(v, await sources.storage.of(v.id, downloads(v))))
  );
}

// The Volumes in the parishes of the install come first, in the order of the
// parishes and of Astia, with their Astia names. Any other Volume has only its
// id. When Astia is not available for a parish, its Volumes have no names.
export async function installBooks(
  sources: Sources,
  parishes: string[]
): Promise<HereBook[]> {
  const { astia, storage } = sources;
  async function installed(v: Described) {
    return bookOf(v, await storage.of(v.id, downloads(v)));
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
        digitized: true,
        sshy: null
      })),
      archiveId: null,
      archive: null
    }))
  ]);
}
