// The way that a Change was made: by hand (none), or through the assistant with
// an applied Proposal (ADR-0025). An apply runs the operations of the app
// inside `madeVia`. Every Change that the app writes during such an operation
// records this, on all paths that write a Change. Edits by hand at the same
// time run outside it, so they do not record it.

import { AsyncLocalStorage } from 'node:async_hooks';

import type { ChangeVia } from '@/common/types';

const current = new AsyncLocalStorage<ChangeVia>();

// Runs `run`, and its Changes record `via`.
export async function madeVia<T>(
  via: ChangeVia,
  run: () => Promise<T> | T
): Promise<T> {
  return await current.run(via, async () => await run());
}

// The way that the current Change is made. The result is null for an edit by
// hand.
export function viaNow(): ChangeVia | null {
  return current.getStore() ?? null;
}
