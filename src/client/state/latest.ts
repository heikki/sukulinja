import { ApiError } from '@/client/dataset-api';

// One request at a time. A new request aborts the last one.
export class Latest {
  private abort: AbortController | null = null;

  // The answer. It is null after a failure, and undefined when a later request
  // replaced it.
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
