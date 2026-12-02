// The app opens again on the last view (src/server/app/last-view.ts). The page
// sends its URL to the server after it stays there for a short time.

const SETTLE_MS = 1000;

let timer: ReturnType<typeof setTimeout> | null = null;

export function reportView() {
  if (timer !== null) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    // When the save of a view fails, the app only opens an older view.
    fetch('/last-view', {
      method: 'PUT',
      body: location.pathname + location.search + location.hash
    }).catch(() => undefined);
  }, SETTLE_MS);
}
