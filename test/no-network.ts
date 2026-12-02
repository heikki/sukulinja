// Every `bun test` run loads this first (bunfig.toml). A request outside this
// machine fails its test. Tests answer for Astia and Claude themselves. Where
// the network is open (CI, or a cloud session that can reach Astia), a test
// with an outside request would else still pass.

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '0.0.0.0']);

const realFetch = globalThis.fetch;

function urlOf(input: string | URL | Request) {
  return new URL(input instanceof Request ? input.url : input);
}

async function localFetch(
  input: string | URL | Request,
  init?: RequestInit
): Promise<Response> {
  const url = urlOf(input);
  if (!LOCAL_HOSTS.has(url.hostname)) {
    throw new Error(
      `A test reached past this machine: ${url.origin}. Give it a fake instead.`
    );
  }
  return await realFetch(input, init);
}

globalThis.fetch = Object.assign(localFetch, {
  preconnect: realFetch.preconnect
});
