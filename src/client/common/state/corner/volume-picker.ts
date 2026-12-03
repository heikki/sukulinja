import { signal } from '@lit-labs/signals';

import type { DatasetApi } from '@/client/common/data/dataset-api';
import type { AppApi } from '@/client/common/data/dataset-api/app';
import type { Readable } from '@/client/common/state/store';
import type {
  BookSuggestion,
  ChurchBookArchive,
  ChurchBookVolume,
  VolumeChoice
} from '@/shared/types';

// The state of the Volume picker. The element makes a new state each time it
// opens.
//
// - `own` holds the parishes of the dataset. `others` holds the other parishes
//   of the install.
// - `listed` holds the ids of the Volumes on the Book list.
// - `fits` holds the Expected entries of one person with the Volumes that fit
//   them. `referenceFits` holds the Volumes that the reference of a source fits.
//
// `list`, `addParish` and `removeParish` throw ApiError for a refusal.
export interface VolumePicker {
  // It is null until known, and 'failed' when not known.
  own: Readable<ChurchBookArchive[] | 'failed' | null>;
  others: Readable<ChurchBookArchive[]>;
  parish: Readable<ChurchBookArchive | null>;
  // It is null until known, and 'failed' when not known.
  volumes: Readable<ChurchBookVolume[] | 'failed' | null>;
  listed: Readable<ReadonlySet<string>>;
  // It is null for no person. Its `found` is null until known.
  fits: Readable<{ personId: number; found: BookSuggestion[] | null } | null>;
  // It is null until known, or without a reference.
  referenceFits: Readable<VolumeChoice[] | null>;
  // A pick of the shown parish does nothing.
  pick: (parish: ChurchBookArchive | null) => void;
  fitsOf: (personId: number | null) => void;
  list: (volumeId: string, archiveId: string) => Promise<void>;
  addParish: (archive: ChurchBookArchive) => Promise<void>;
  removeParish: (parish: ChurchBookArchive) => Promise<void>;
}

interface VolumePickerDeps {
  api: Pick<
    DatasetApi,
    'archives' | 'bookList' | 'listBook' | 'personBooks' | 'volumeChoices'
  >;
  app: Pick<AppApi, 'parishes' | 'churchBooks' | 'addParish' | 'removeParish'>;
  // It gets a call after `list` changes the Book list.
  listed?: () => void;
}

export interface PickerOpen {
  // It gives the title of the parish that opens first. The state reads it after
  // the parishes come.
  archive: () => string | null;
  // The Citation whose reference gives the fits.
  citationId: number | null;
}

export function openVolumePicker(
  { api, app, listed: told = () => undefined }: VolumePickerDeps,
  { archive, citationId }: PickerOpen
): VolumePicker {
  const own = signal<ChurchBookArchive[] | 'failed' | null>(null);
  const others = signal<ChurchBookArchive[]>([]);
  const parish = signal<ChurchBookArchive | null>(null);
  const volumes = signal<ChurchBookVolume[] | 'failed' | null>(null);
  const listed = signal<ReadonlySet<string>>(new Set());
  const fits = signal<{
    personId: number;
    found: BookSuggestion[] | null;
  } | null>(null);
  const referenceFits = signal<VolumeChoice[] | null>(null);

  function pick(next: ChurchBookArchive | null) {
    const shown = parish.get();
    if (next?.archiveId === shown?.archiveId && volumes.get() !== null) return;
    parish.set(next);
    volumes.set(null);
    if (next !== null) void loadVolumes(next);
  }

  async function loadVolumes(of: ChurchBookArchive) {
    const got = await app
      .churchBooks({ archiveId: of.archiveId })
      .catch(() => 'failed' as const);
    if (parish.get() === of) volumes.set(got);
  }

  // The parish `open` opens, else the shown parish, else the parish of
  // `archive`, else the first parish.
  async function loadParishes(open: ChurchBookArchive | null = null) {
    const [ownGot, all] = await Promise.all([
      api.archives().catch(() => 'failed' as const),
      app.parishes().catch(() => [])
    ]);
    own.set(ownGot);
    const ids = new Set(
      ownGot === 'failed' ? [] : ownGot.map((a) => a.archiveId)
    );
    others.set(all.filter((a) => !ids.has(a.archiveId)));
    const parishes = [...(ownGot === 'failed' ? [] : ownGot), ...others.get()];
    const title = archive();
    const shownIn = parishes.find((p) => p.title === title) ?? null;
    pick(open ?? parish.get() ?? shownIn ?? parishes[0] ?? null);
  }

  async function loadListed() {
    const books = await api.bookList().catch(() => []);
    listed.set(new Set(books.map((b) => b.id)));
  }

  async function loadReferenceFits(id: number) {
    const choices = await api
      .volumeChoices({ citationId: id })
      .catch(() => null);
    referenceFits.set(choices?.fits ?? []);
  }

  async function loadFits(personId: number) {
    fits.set({ personId, found: null });
    const found = await api.personBooks({ personId }).catch(() => []);
    if (fits.get()?.personId === personId) fits.set({ personId, found });
  }

  void loadParishes();
  void loadListed();
  if (citationId !== null) void loadReferenceFits(citationId);

  return {
    own,
    others,
    parish,
    volumes,
    listed,
    fits,
    referenceFits,
    pick,
    fitsOf(personId) {
      if (personId === null) fits.set(null);
      else if (fits.get()?.personId !== personId) void loadFits(personId);
    },
    async list(volumeId, archiveId) {
      const books = await api.listBook({ volumeId, archiveId });
      listed.set(new Set(books.map((b) => b.id)));
      told();
    },
    async addParish(found) {
      await app.addParish({ archiveId: found.archiveId });
      await loadParishes(found);
    },
    async removeParish(gone) {
      await app.removeParish({ archiveId: gone.archiveId });
      parish.set(null);
      await loadParishes();
    }
  };
}
