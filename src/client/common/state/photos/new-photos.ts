import { signal } from '@lit-labs/signals';

import { ApiError } from '@/client/common/data/dataset-api';
import type { DatasetApi } from '@/client/common/data/dataset-api';
import type { Readable } from '@/client/common/state/store';
import type { AddedPhoto, PhotoRow } from '@/shared/types';

import type { PhotoFilter, Photos } from '.';
import { busy } from './viewer';
import type { PhotoViewer } from './viewer';

interface Adding {
  done: number;
  of: number;
}

// New pictures, and the Origin that their form starts with.
export interface WaitingPhotos {
  files: File[];
  origin: string;
}

// The Origin that the form of new Photos starts with. It is the Origin of the
// filter. For another filter, it is the Origin of the newest Photo that has
// one, because a person often adds the Photos of one album in many parts.
function originForNew(all: PhotoRow[], filter: PhotoFilter) {
  if ('origin' in filter) return filter.origin ?? '';
  const newest = all
    .filter((p) => p.origin !== null)
    .reduce<PhotoRow | null>(
      (a, p) => (a !== null && a.id > p.id ? a : p),
      null
    );
  return newest?.origin ?? '';
}

// This module takes new pictures into the dataset, from a drop or from the file
// picker. First the pictures wait for their Origin. Then the app adds them, and shows the first
// one. An add can take a long time, and the person can start another change
// during it. Then the app does not show the new Photo, so the change stays.
export interface NewPhotos {
  // False while an add runs, or while the Photo viewer has a pending change.
  canTake: () => boolean;
  // The new pictures that wait for the person to give their Origin. The Photos
  // view asks for it, and the corner opens the view.
  waiting: Readable<WaitingPhotos | null>;
  // The pictures wait after a load of the Photos ends, so the Origin of the form
  // does not change while the person types. A wait does nothing when the app
  // cannot take pictures now.
  wait: (files: File[]) => Promise<void>;
  // The person gave the Origin or cancelled.
  stopWaiting: () => void;
  // Adds the waiting pictures one after another, and gives the new Photos the
  // Origin of this title, if any. Then it shows the first new Photo, else the
  // first Photo that the dataset had.
  add: (origin: string | null) => Promise<void>;
  adding: Readable<Adding | null>;
  refused: Readable<string[]>;
  dismiss: () => void;
}

interface Deps {
  photos: Photos;
  photoViewer: PhotoViewer;
  // True while a change in the Scan viewer waits for its save.
  scanPending: () => boolean;
  show: (photo: PhotoRow) => void;
}

// Sends the refusal of the app to `why`. Any other error is a bug.
async function noting<T>(why: string[], ask: () => Promise<T>) {
  try {
    return await ask();
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    why.push(err.message);
    return null;
  }
}

export function openNewPhotos(
  api: DatasetApi,
  { photos, photoViewer, scanPending, show }: Deps
): NewPhotos {
  const adding = signal<Adding | null>(null);
  const refused = signal<string[]>([]);
  const waiting = signal<WaitingPhotos | null>(null);
  // The number of the last wait. A newer wait or a stop drops an older one.
  let waits = 0;

  function canTake() {
    return adding.get() === null && !busy(photoViewer.mode.get());
  }

  // Adds the files one at a time, to say how far it has got.
  async function upload(files: File[], why: string[]) {
    const got: AddedPhoto[] = [];
    for (const [i, file] of files.entries()) {
      const one = await noting(why, async () => await api.addPhoto(file));
      if (one !== null) got.push(one);
      adding.set({ done: i + 1, of: files.length });
    }
    return got;
  }

  // The new Photos get the Origin. A Photo that the dataset had keeps its own
  // Origin. After a refusal, they stay as they were.
  async function withOrigin(got: AddedPhoto[], origin: string, why: string[]) {
    const photoIds = got.filter((g) => !g.already).map((g) => g.photo.id);
    if (photoIds.length === 0) return got;
    const set = await noting(
      why,
      async () => await api.setOrigin({ photoIds, origin })
    );
    const byId = new Map((set ?? []).map((p) => [p.id, p]));
    return got.map((g) => ({ ...g, photo: byId.get(g.photo.id) ?? g.photo }));
  }

  // Gives the first new Photo, else the first Photo that the dataset had, else
  // null.
  async function added(files: File[], origin: string | null, why: string[]) {
    const got = await upload(files, why);
    const named = origin === null ? got : await withOrigin(got, origin, why);
    return named.find((g) => !g.already)?.photo ?? named[0]?.photo ?? null;
  }

  return {
    canTake,
    waiting,
    async wait(files) {
      if (!canTake()) return;
      waits += 1;
      const mine = waits;
      refused.set([]);
      // After a failed load, the view needs the Photos to show the new ones.
      const rows = await photos.loaded();
      if (mine !== waits) return;
      waiting.set({
        files,
        origin: originForNew(rows ?? [], photos.filter.get())
      });
    },
    stopWaiting() {
      waits += 1;
      waiting.set(null);
    },
    async add(origin) {
      const files = waiting.get()?.files ?? [];
      if (files.length === 0 || adding.get() !== null) return;
      waiting.set(null);
      const why: string[] = [];
      refused.set([]);
      adding.set({ done: 0, of: files.length });
      let first: PhotoRow | null;
      try {
        first = await added(files, origin, why);
      } finally {
        adding.set(null);
        refused.set(why);
        void photos.refresh();
      }
      if (first === null || busy(photoViewer.mode.get()) || scanPending()) {
        return;
      }
      show(first);
    },
    adding,
    refused,
    dismiss() {
      refused.set([]);
    }
  };
}
