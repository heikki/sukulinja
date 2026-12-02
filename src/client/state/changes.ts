import { signal } from '@lit-labs/signals';

import type { DatasetApi } from '@/client/dataset-api';
import type { Change } from '@/common/types';

import { Latest } from './latest';
import type { Readable } from './selected';

// The Changes of the dataset. The app writes them with each action, so the
// state asks for them again each time a view shows them.
export interface Changes {
  // Every Change, newest first. It is null until they come.
  all: Readable<Change[] | null | 'failed'>;
  // Asks for them again, and keeps the last ones until the new ones come.
  load: () => void;
  // Removes every Change. It throws an ApiError when the app fails.
  clear: () => Promise<void>;
}

export function openChanges(api: DatasetApi): Changes {
  const all = signal<Change[] | null | 'failed'>(null);
  const req = new Latest();

  async function load() {
    const rows = await req.run(async (s) => await api.changes(s));
    if (rows === undefined) return;
    all.set(rows ?? 'failed');
  }

  return {
    all,
    load() {
      void load();
    },
    async clear() {
      await api.clearChanges();
      req.stop();
      all.set([]);
    }
  };
}
