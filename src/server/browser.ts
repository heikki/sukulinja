// eslint-disable-next-line sukulinja/client-server-apart -- The server serves the page of the client.
import indexHtml from '@/client/index.html';

import { lastViewRoute } from './app/last-view';
import type { DatasetRegistry } from './datasets/registry';
import { createApi, createStaticFetch } from './server';
import type { ApiOptions } from './server';

// Serves the app to a browser tab, for `bun dev` and the e2e tests. It serves
// the page that Bun bundles from src/client and the API on the datasets of the
// registry, on a free port of this computer.
export function serveInBrowser(
  registry: DatasetRegistry,
  { hmr = false, ...options }: ApiOptions & { hmr?: boolean } = {}
) {
  const api = createApi(registry, options);
  // A browser tab keeps its own URL, so the server drops the last view of the
  // page.
  const fetch = lastViewRoute(
    () => undefined,
    createStaticFetch({ api, staticRoots: ['src/client'] })
  );
  return Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    // Imports stream progress during slow photo downloads. This keeps the
    // connection open during quiet times. The default idleTimeout is only 10s.
    idleTimeout: 255,
    routes: {
      '/': indexHtml,
      '/d/:slug/api/*': false,
      '/d/:slug/media/*': false,
      '/d/:slug/thumbs/*': false,
      '/d/:slug': indexHtml,
      '/d/:slug/*': indexHtml
    },
    development: { hmr, console: hmr },
    fetch
  });
}
