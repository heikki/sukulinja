// Test support: an SSHY that answers from the parishes of the test.

import type { SshyBook, SshyPage } from './pages';
import { SshyError } from './sshy';
import type { Sshy, SshyLogin } from './sshy';

export interface MemorySshyBook extends Omit<SshyBook, 'images'> {
  // The page numbers of each Image, in order.
  pages: number[][];
}

export type MemorySshy = Sshy & {
  // The requests, in order: "parishes", "books <parish>", "index <book>",
  // "image <book> <n>".
  asked: string[];
  // While it is true, every request fails.
  down: boolean;
};

interface MemoryOptions {
  // The login that it accepts.
  login?: SshyLogin;
  image?: Uint8Array;
}

export const SSHY_LOGIN: SshyLogin = { user: 'member', password: 'secret' };

// The key of `parishes` is the name of the parish.
export function memorySshy(
  parishes: Record<string, MemorySshyBook[]>,
  {
    login = SSHY_LOGIN,
    image = new Uint8Array([0xff, 0xd8])
  }: MemoryOptions = {}
): MemorySshy {
  const names = Object.keys(parishes);
  const books = Object.values(parishes).flat();

  async function ask<T>(what: string, answer: () => T) {
    sshy.asked.push(what);
    if (sshy.down) throw new SshyError(`SSHY is down: ${what}`);
    return await Promise.resolve(answer());
  }

  const sshy: MemorySshy = {
    asked: [],
    down: false,
    parishes: async () =>
      await ask('parishes', () =>
        names.map((name, i) => ({ id: String(i + 1), name }))
      ),
    books: async (parishId) =>
      await ask(`books ${parishId}`, () =>
        parishes[names[Number(parishId) - 1]!]!.map(({ pages, ...book }) => ({
          ...book,
          images: pages.length
        }))
      ),
    index: async (bookId) =>
      await ask(`index ${bookId}`, () =>
        books
          .find((b) => b.id === bookId)!
          .pages.map((pages, i): SshyPage => ({ image: i + 1, pages }))
      ),
    imageBytes: async (bookId, n) =>
      await ask(`image ${bookId} ${n}`, () => image),
    accepts: async (given) =>
      await ask(
        'login',
        () => given.user === login.user && given.password === login.password
      )
  };
  return sshy;
}
