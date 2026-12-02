import { signal } from '@lit-labs/signals';

import { ApiError } from '@/client/dataset-api';
import type { VolumeCitation } from '@/common/types';

import type { Readable } from './selected';
import type { LinkOpen } from './source-open';

// The state of the confirm of the Match of a source: saving, or refused in the
// words of the server.
export type Confirming = 'saving' | { refused: string };

// Confirms the Match of the source with `confirm`, as the menu of its Box asks,
// and gives the state. The state keeps a refusal only while the source is the
// same, and until `forget`.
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
