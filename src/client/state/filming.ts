import { computed, signal } from '@lit-labs/signals';

import type { DatasetApi } from '@/client/dataset-api';
import type { Rescan } from '@/common/types';

import { Latest } from './latest';
import type { Readable } from './selected';

// Tells if Astia scanned the shown Volume again. The state asks one time for
// each Volume while it shows. `rescan` is the question to the user.
// `oldFilming` is true when the Volume has a known new scan and no switch.
export function filmingOf(api: DatasetApi, shownId: () => string | undefined) {
  const rescan = signal<Rescan | null>(null);
  // The new Astia scan of the shown Volume, kept after Not now.
  const known = signal<Rescan | null>(null);
  const oldFilming = computed(() => known.get() !== null);
  // The shown Volume, after Astia answered the question about a new scan.
  const answered = new Set<string>();
  const req = new Latest();

  async function ask(volumeId: string) {
    if (answered.has(volumeId)) return;
    const answer = await req.run(async (signal) => ({
      found: await api.volumeRescan(volumeId, signal)
    }));
    if (answer === null || answer === undefined) return;
    if (shownId() !== volumeId) return;
    answered.add(volumeId);
    rescan.set(answer.found);
    known.set(answer.found);
  }

  // Nothing is known, as before the first shown Volume.
  function forget() {
    req.stop();
    answered.clear();
    switched();
  }

  // The shown Volume is on the new Astia filming.
  function switched() {
    rescan.set(null);
    known.set(null);
  }

  // Asks the question again, as after Not now.
  function askAgain() {
    rescan.set(known.get());
  }

  // The question does not come again until the next show of the Volume.
  function keep() {
    rescan.set(null);
  }

  return {
    rescan: rescan as Readable<Rescan | null>,
    oldFilming: oldFilming as Readable<boolean>,
    ask,
    forget,
    switched,
    askAgain,
    keep
  };
}
