import { signal } from '@lit-labs/signals';

import { ApiError } from '@/client/dataset-api';
import type { DatasetApi } from '@/client/dataset-api';
import type { PhotoRow } from '@/common/types';

import { Latest } from './latest';
import type { Readable } from './selected';

// The progress of the add of pictures from disk: the number done and the total.
export interface Adding {
  done: number;
  of: number;
}

// Every Photo of the dataset, as the Photos view lists them. The state asks for
// them at the first show. It asks again after a save or removal of a Tag,
// because that changes their people. It also asks again after an add or delete
// of a Photo.
export interface Photos {
  // The Photos with no link or Tag come first, then the others in the import
  // order. It is null until they come.
  all: Readable<PhotoRow[] | null | 'failed'>;
  // Asks for them, unless they came or a request runs.
  load: () => void;
  // As load, but waits for them. The result is null after a failure.
  loaded: () => Promise<PhotoRow[] | null>;
  // Asks for them again, after an earlier request.
  refresh: () => void;
  // Adds the pictures one after another. The result is the first new Photo,
  // else the first existing Photo, else null.
  add: (files: File[]) => Promise<PhotoRow | null>;
  // The progress while the state adds pictures.
  adding: Readable<Adding | null>;
  // The reasons for the failed adds of the last pictures, in the words of the
  // server.
  refused: Readable<string[]>;
  // Forgets the reasons.
  dismiss: () => void;
}

export function openPhotos(api: DatasetApi): Photos {
  const all = signal<PhotoRow[] | null | 'failed'>(null);
  const adding = signal<Adding | null>(null);
  const refused = signal<string[]>([]);
  const req = new Latest();
  let asked = false;
  let asking: Promise<void> = Promise.resolve();

  async function load() {
    asked = true;
    const rows = await req.run(async (s) => await api.photos(s));
    if (rows === undefined) return;
    if (rows === null) asked = false;
    // A failed refresh keeps the shown Photos.
    if (rows !== null || !Array.isArray(all.get())) all.set(rows ?? 'failed');
  }

  function refresh() {
    if (asked || Array.isArray(all.get())) void load();
  }

  async function add(files: File[]) {
    if (files.length === 0 || adding.get() !== null) return null;
    const why: string[] = [];
    let added: PhotoRow | null = null;
    let had: PhotoRow | null = null;
    refused.set([]);
    adding.set({ done: 0, of: files.length });
    try {
      for (const [i, file] of files.entries()) {
        try {
          // eslint-disable-next-line no-await-in-loop -- one at a time, to say how far it's got
          const { photo, already } = await api.addPhoto(file);
          if (already) had ??= photo;
          else added ??= photo;
        } catch (err) {
          if (!(err instanceof ApiError)) throw err;
          why.push(err.message);
        }
        adding.set({ done: i + 1, of: files.length });
      }
    } finally {
      adding.set(null);
      refused.set(why);
      refresh();
    }
    return added ?? had;
  }

  return {
    all,
    load() {
      if (!asked) asking = load();
    },
    async loaded() {
      if (!asked) asking = load();
      await asking;
      const rows = all.get();
      return Array.isArray(rows) ? rows : null;
    },
    refresh,
    add,
    adding,
    refused,
    dismiss() {
      refused.set([]);
    }
  };
}
