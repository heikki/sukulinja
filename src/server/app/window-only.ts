import { randomBytes, timingSafeEqual } from 'node:crypto';

import { sameOriginPath } from './last-view';

// The server of the app answers only its own window. It does not answer a
// browser on this Mac or another computer. Each launch makes a new key. The
// window opens on enterUrl, which changes the key for a cookie and then goes to
// the requested page. So the key is never in a URL that the page can give to
// others.

const ENTER_PATH = '/enter';
const COOKIE = 'sukulinja-window';

export function newWindowKey() {
  return randomBytes(32).toString('base64url');
}

// `view` is the path of the first page of the window, with its hash.
export function enterUrl(base: URL, key: string, view = '/') {
  const url = new URL(ENTER_PATH, base);
  url.searchParams.set('key', key);
  url.searchParams.set('next', view);
  return url.toString();
}

function matches(given: string | null, key: string) {
  if (given === null) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

function cookieOf(req: Request) {
  const header = req.headers.get('cookie') ?? '';
  for (const part of header.split(';')) {
    const [name, ...value] = part.trim().split('=');
    if (name === COOKIE) return value.join('=');
  }
  return null;
}

function forbidden() {
  return new Response(null, { status: 403 });
}

export function windowOnly(
  key: string,
  fetch: (req: Request) => Promise<Response>
) {
  return async (req: Request) => {
    const url = new URL(req.url);
    if (url.pathname === ENTER_PATH) {
      if (!matches(url.searchParams.get('key'), key)) return forbidden();
      return new Response(null, {
        status: 303,
        headers: {
          'Location':
            sameOriginPath(url.searchParams.get('next') ?? '/', url) ?? '/',
          'Set-Cookie': `${COOKIE}=${key}; Path=/; HttpOnly; SameSite=Strict`
        }
      });
    }
    if (!matches(cookieOf(req), key)) return forbidden();
    return await fetch(req);
  };
}
