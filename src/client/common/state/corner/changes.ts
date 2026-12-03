import { signal } from '@lit-labs/signals';

import type { DatasetApi } from '@/client/common/data/dataset-api';
import { Latest } from '@/client/common/state/store';
import type { Readable } from '@/client/common/state/store';
import type { Change } from '@/shared/types';

// The Changes of the dataset. The app writes them with each action, so the
// state asks for them again each time a view shows them.
export interface Changes {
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
