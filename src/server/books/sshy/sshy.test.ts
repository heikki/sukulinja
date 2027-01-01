import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { NoImageError } from '@/server/books/astia/astia';

import { openSshy, SshyError } from './sshy';
import type { SshyLogin } from './sshy';

const SITE = 'https://www.sukuhistoria.fi/sshy/';
const PAGES = `${SITE}sivut/jasenille/paikat.php`;
const LOGIN = { user: 'jäsen', password: 'sala:sana' };
const JPEG = new Uint8Array([0xff, 0xd8, 1]);

let dir = '';
let answers: Record<string, () => Response> = {};
let sent: Array<{ url: string; login: string }> = [];
let login: SshyLogin | null = LOGIN;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'sshy-'));
  answers = {
    [`${PAGES}?type=1`]: () =>
      new Response('<tr><td><a href="?plid=1">Keksitty</a></td></tr>')
  };
  sent = [];
  login = LOGIN;
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function answer(url: string, init: RequestInit) {
  const given = new Headers(init.headers).get('Authorization') ?? '';
  const read = Buffer.from(given.replace('Basic ', ''), 'base64');
  sent.push({ url, login: read.toString() });
  const known = answers[url];
  return await Promise.resolve(
    known === undefined ? new Response('', { status: 404 }) : known()
  );
}

function open() {
  return openSshy(dir, async () => await Promise.resolve(login), {
    fetch: answer,
    sleep: async () => {
      await Promise.resolve();
    }
  });
}

async function failure(of: Promise<unknown>) {
  return await of.then(
    () => null,
    (err: unknown) => err
  );
}

test('sends the login of the member, and keeps the lists', async () => {
  const parishes = [{ id: '1', name: 'Keksitty' }];
  expect(await open().parishes()).toEqual(parishes);
  expect(sent).toEqual([{ url: `${PAGES}?type=1`, login: 'jäsen:sala:sana' }]);
  expect(await open().parishes()).toEqual(parishes);
  expect(sent).toHaveLength(1);
});

test('asks for nothing without a login', async () => {
  login = null;
  expect(await failure(open().parishes())).toMatchObject({
    shown: "Turn on SSHY in Settings and sign in to see this volume's images."
  });
  expect(sent).toEqual([]);
});

test('tells when SSHY refuses the login', async () => {
  answers[`${PAGES}?type=1`] = () => new Response('', { status: 401 });
  const sshy = open();
  expect(await sshy.accepts(LOGIN)).toBe(false);
  expect(await failure(sshy.parishes())).toMatchObject({
    shown:
      "SSHY didn't accept the username and password. Check them in Settings."
  });
});

test('does not keep a page with no list', async () => {
  answers[`${PAGES}?type=1`] = () => new Response('<p>Huoltokatko</p>');
  const sshy = open();
  expect(await failure(sshy.parishes())).toBeInstanceOf(SshyError);
  answers[`${PAGES}?type=1`] = () =>
    new Response('<tr><td><a href="?plid=2">Toinen</a></td></tr>');
  expect(await sshy.parishes()).toEqual([{ id: '2', name: 'Toinen' }]);
});

test('gets an Image through its page', async () => {
  const jpeg = `${SITE}kirjat/keksitty/kuvat/24.jpg`;
  answers[`${PAGES}?bid=100&pnum=24`] = () =>
    new Response(
      '<img src="../../kirjat/keksitty/kuvat/24.jpg" id="bookimage">'
    );
  answers[jpeg] = () => new Response(JPEG);
  expect(await open().imageBytes('100', 24)).toEqual(JPEG);
  expect(sent.at(-1)).toEqual({ url: jpeg, login: 'jäsen:sala:sana' });
});

test('sends the login to no other site', async () => {
  answers[`${PAGES}?bid=100&pnum=1`] = () =>
    new Response('<img src="https://example.com/1.jpg" id="bookimage">');
  expect(await failure(open().imageBytes('100', 1))).toBeInstanceOf(
    NoImageError
  );
  expect(sent).toHaveLength(1);
});

test('tells of a connection that stops in the middle of the answer', async () => {
  answers[`${PAGES}?type=1`] = () =>
    new Response(
      new ReadableStream({
        start(body) {
          body.error(new Error('reset'));
        }
      })
    );
  expect(await failure(open().parishes())).toBeInstanceOf(SshyError);
});

test('corrects the names in a list that an earlier version kept', async () => {
  const list = [{ id: '394', name: 'PieksÃ¤mÃ¤ki' }];
  await Bun.write(
    join(dir, 'parishes.json'),
    JSON.stringify({ at: Date.now(), list })
  );
  expect(await open().parishes()).toEqual([{ id: '394', name: 'Pieksämäki' }]);
  expect(sent).toEqual([]);
});
