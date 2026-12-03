import { signal } from '@lit-labs/signals';

import { ApiError } from '@/client/common/data/dataset-api';
import type { Readable } from '@/client/common/state/store';
import type { VolumeCitation } from '@/shared/types';

import type { LinkOpen } from './source-open';

export type Confirming = 'saving' | { refused: string };

// The state keeps a refusal only while the source is the same, and until
// `forget`.
export function confirmingSource(
  source: Readable<LinkOpen | null>,
  confirm: (row: Pick<VolumeCitation, 'citation' | 'link'>) => Promise<void>
) {
  const status = signal<Confirming | null>(null);

  async function run() {
    const shown = source.get();
    const link = shown?.link;
    if (shown === null || link?.certainty !== 'match') return;
    if (status.get() === 'saving') return;
    status.set('saving');
    try {
      await confirm({ citation: shown.citation, link });
      status.set(null);
    } catch (err) {
      status.set(null);
      if (!(err instanceof ApiError)) throw err;
      if (source.get() === shown) status.set({ refused: err.message });
    }
  }

  function forget() {
    if (status.get() !== 'saving') status.set(null);
  }

  return { status: status as Readable<Confirming | null>, run, forget };
}
