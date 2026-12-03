// Loads the Images next to the shown Image into the cache of the webview. So a
// step onto one shows it immediately. It loads one at a time, in the requested
// order, because the lane of the server takes the first request that comes when
// it is idle. The server also drops an aborted request.

type Load = (url: string, signal: AbortSignal) => Promise<unknown>;

async function load(url: string, signal: AbortSignal) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(String(res.status));
  await res.arrayBuffer();
}

interface Job {
  url: string;
  abort: AbortController;
}

export class Prefetch {
  private queue: string[] = [];
  private current: Job | null = null;
  private readonly fetched = new Set<string>();

  constructor(private readonly loader: Load = load) {}

  // Loads these in order, after the current request if it is one of them.
  want(urls: string[]) {
    this.keep(urls);
    this.queue = urls.filter(
      (url) => !this.fetched.has(url) && url !== this.current?.url
    );
    this.pump();
  }

  // Aborts the current request unless it is one of these, and starts no more.
  keep(urls: string[]) {
    this.queue = [];
    if (this.current !== null && !urls.includes(this.current.url)) {
      this.current.abort.abort();
      this.current = null;
    }
  }

  private pump() {
    const url = this.current === null ? this.queue.shift() : undefined;
    if (url === undefined) return;
    const job: Job = { url, abort: new AbortController() };
    this.current = job;
    void this.loader(url, job.abort.signal)
      .then(() => this.fetched.add(url))
      .catch(() => undefined)
      .finally(() => {
        if (this.current !== job) return;
        this.current = null;
        this.pump();
      });
  }
}
