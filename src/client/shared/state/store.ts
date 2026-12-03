// The parts that every store uses.

import { ApiError } from '@/client/shared/data/dataset-api';

// A signal as its readers see it. Only the verbs of the store change it.
export interface Readable<T> {
  get: () => T;
}

// One request at a time. A new request aborts the last one.
export class Latest {
  private abort: AbortController | null = null;

  // It is null after a failure, and undefined when a later request replaced it.
  async run<T>(ask: (signal: AbortSignal) => Promise<T>) {
    this.stop();
    const abort = new AbortController();
    this.abort = abort;
    try {
      return await ask(abort.signal);
    } catch (err) {
      if (abort.signal.aborted) return undefined;
      if (err instanceof ApiError) return null;
      throw err;
    }
  }

  stop() {
    this.abort?.abort();
  }
}
