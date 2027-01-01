// SSHY over HTTP. Its member site has photographs of church books that Astia
// does not have. The site needs the username and the password of a member.

import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

import { AstiaError, NoImageError } from '@/server/books/astia/astia';
import { trusted } from '@/shared/trusted';

import { corrected, decoded } from './decode';
import { booksOf, imageSrcOf, indexOf, parishesOf } from './pages';
import type { SshyBook, SshyPage, SshyParish } from './pages';

const SITE = 'https://www.sukuhistoria.fi/sshy/sivut/jasenille/paikat.php';
const USER_AGENT = 'sukulinja-citation-mapper/0.1';
const REQUEST_GAP_MS = 1000;
const TIMEOUT_MS = 20_000;
// SSHY adds books, so the client asks for each list again after this time.
const LIST_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export interface SshyLogin {
  user: string;
  password: string;
}

export interface Sshy {
  parishes: () => Promise<SshyParish[]>;
  books: (parishId: string) => Promise<SshyBook[]>;
  // The Images of the book in order, with their page numbers.
  index: (bookId: string) => Promise<SshyPage[]>;
  // The function throws NoImageError when SSHY has no such Image.
  imageBytes: (bookId: string, image: number) => Promise<Uint8Array>;
  // True when SSHY lets the member in. The function throws when SSHY does not
  // answer.
  accepts: (login: SshyLogin) => Promise<boolean>;
}

const FAILED = "SSHY couldn't be reached or gave no answer.";
export const NO_LOGIN =
  "Turn on SSHY in Settings and sign in to see this volume's images.";
const BAD_LOGIN =
  "SSHY didn't accept the username and password. Check them in Settings.";

// A failed request to SSHY. The app gets from SSHY the Images that Astia does
// not have. Thus each caller of Astia handles both failures in the same way.
export class SshyError extends AstiaError {
  override name = 'SshyError';
  override readonly shown: string;
  constructor(message: string, shown = FAILED, options?: ErrorOptions) {
    super(message, options);
    this.shown = shown;
  }
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

interface SshyOptions {
  fetch?: Fetch;
  sleep?: (ms: number) => Promise<void>;
}

function authorization({ user, password }: SshyLogin) {
  return `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`;
}

function pageOf(query: Record<string, string>) {
  return `${SITE}?${new URLSearchParams(query).toString()}`;
}

// The login goes only to the site of SSHY.
function imageAddress(src: string | null, page: string) {
  if (src === null) return null;
  const url = URL.parse(src, page);
  return url?.origin === new URL(SITE).origin ? url.href : null;
}

// `loginNow` gives the login of the member, or null when the person gave none.
// The client keeps the lists of parishes and books in `cacheDir`. It sends the
// requests for pages one at a time with a gap. The request for the JPEG of an
// Image goes at once, because a person waits for it.
export function openSshy(
  cacheDir: string,
  loginNow: () => Promise<SshyLogin | null>,
  options: SshyOptions = {}
): Sshy {
  const send = options.fetch ?? fetch;
  const sleep = options.sleep ?? Bun.sleep;
  let gate: Promise<unknown> = Promise.resolve();
  const lists = new Map<string, Promise<unknown>>();
  // The old lists that the client asked for again in this run.
  const renewed = new Set<string>();

  // `read` reads the answer. A connection can stop in the middle of it.
  async function request<T>(
    url: string,
    login: SshyLogin,
    read: (res: Response) => Promise<T>
  ) {
    try {
      const res = await send(url, {
        headers: {
          'User-Agent': USER_AGENT,
          'Authorization': authorization(login)
        },
        signal: AbortSignal.timeout(TIMEOUT_MS)
      });
      return await read(res);
    } catch (err) {
      if (err instanceof SshyError) throw err;
      throw new SshyError(`no answer on ${url}`, FAILED, { cause: err });
    }
  }

  async function bytesOf(url: string) {
    const login = await loginNow();
    if (login === null) throw new SshyError('no login', NO_LOGIN);
    return await request(url, login, async (res) => {
      if (res.status === 401) throw new SshyError('401', BAD_LOGIN);
      if (res.status === 404) return null;
      if (!res.ok) throw new SshyError(`${res.status} on ${url}`);
      return await res.bytes();
    });
  }

  async function throttled<T>(fn: () => Promise<T>) {
    const run = gate.then(fn);
    gate = run
      .catch(() => undefined)
      .then(async () => {
        await sleep(REQUEST_GAP_MS);
      });
    return await run;
  }

  async function html(url: string) {
    const bytes = await throttled(async () => await bytesOf(url));
    if (bytes === null) throw new SshyError(`404 on ${url}`);
    return decoded(bytes);
  }

  // Reads the list from the site and keeps it. A list with no rows is a page
  // that the client cannot read, so the client does not keep it.
  async function listNow<T>(
    file: string,
    url: string,
    read: (page: string) => T[]
  ) {
    const list = read(await html(url));
    if (list.length === 0) throw new SshyError(`no rows on ${url}`);
    await mkdir(cacheDir, { recursive: true });
    await Bun.write(file, JSON.stringify({ at: Date.now(), list }));
    return list;
  }

  // An earlier version of the app kept lists with wrong characters in the
  // names. The function corrects them.
  async function keptList<T>(file: string) {
    try {
      const text = corrected(await Bun.file(file).text());
      return trusted<{ at: number; list: T[] }>(JSON.parse(text));
    } catch {
      return null;
    }
  }

  // An old list is better than a wait. So the client gives it, and gets the new
  // list for the next time.
  async function listOf<T>(
    name: string,
    url: string,
    read: (page: string) => T[]
  ) {
    const file = join(cacheDir, `${name}.json`);
    const kept = await keptList<T>(file);
    if (kept === null) return await listNow(file, url, read);
    if (Date.now() - kept.at > LIST_AGE_MS && !renewed.has(name)) {
      renewed.add(name);
      void listNow(file, url, read).catch(() => undefined);
    }
    return kept.list;
  }

  // Callers that ask in the meantime share the request.
  async function shared<T>(
    name: string,
    url: string,
    read: (page: string) => T[]
  ) {
    let hit = lists.get(name);
    if (hit === undefined) {
      hit = listOf(name, url, read).finally(() => {
        lists.delete(name);
      });
      lists.set(name, hit);
    }
    return trusted<T[]>(await hit);
  }

  return {
    parishes: async () =>
      await shared('parishes', pageOf({ type: '1' }), parishesOf),

    books: async (parishId) =>
      await shared(`books-${parishId}`, pageOf({ plid: parishId }), booksOf),

    async index(bookId) {
      const url = pageOf({ bid: bookId });
      const pages = indexOf(await html(url));
      if (pages.length === 0) throw new SshyError(`no Images on ${url}`);
      return pages;
    },

    // Only the page of the Image gives the address of its JPEG.
    async imageBytes(bookId, image) {
      const page = pageOf({ bid: bookId, pnum: String(image) });
      const jpeg = imageAddress(imageSrcOf(await html(page)), page);
      const bytes = jpeg === null ? null : await bytesOf(jpeg);
      if (bytes?.[0] !== 0xff || bytes[1] !== 0xd8) {
        throw new NoImageError(`no image on ${page}`);
      }
      return bytes;
    },

    async accepts(login) {
      const { status, ok } = await request(
        pageOf({ type: '1' }),
        login,
        async (res) => await Promise.resolve(res)
      );
      if (status === 401) return false;
      if (!ok) throw new SshyError(`${status} on the parish list`);
      return true;
    }
  };
}
