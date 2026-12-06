// The sync operation of a dataset (shared/operations/sync). It reads the other
// dataset through its services.

import { Refusal } from '@/server/common/operations';
import type { Handlers } from '@/server/common/operations';
import type { SYNC_OPERATIONS } from '@/shared/operations/sync';

import type { DatasetServices } from './services';
import { SYNC_PARTS } from './sync/sync';

// The other datasets of the app, by slug, with their names.
interface Others {
  list: () => Promise<Array<{ slug: string; name: string }>>;
  open: (slug: string) => DatasetServices | null;
}

export function syncOperations(
  services: DatasetServices,
  others: Others
): Handlers<typeof SYNC_OPERATIONS> {
  return {
    async syncFrom({ dataset, parts }) {
      const there = others.open(dataset);
      if (there === null) throw new Refusal(404, 'No such other dataset.');
      const named = (await others.list()).find((d) => d.slug === dataset);
      return await services.sync.run(there.syncSource(), {
        from: named?.name ?? dataset,
        parts: parts ?? SYNC_PARTS
      });
    }
  };
}
