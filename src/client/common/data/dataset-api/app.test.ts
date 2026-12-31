// Tests the app-wide adapter against the server of the app, in-process. The
// server answers each call. A refusal reaches the page in the words of the
// server.

import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  JUVA,
  juvaAstia,
  memorySshy,
  SSHY_LOGIN
} from '@/server/books/testing';
import { withoutEnvironmentKeys } from '@/server/common/claude/testing';
import { memoryKeyStore } from '@/server/common/key-store';
import { DatasetRegistry } from '@/server/datasets/registry';
import { createApi, createStaticFetch } from '@/server/server';

import { ApiError } from '.';
import { openAppApi } from './app';
import type { AppApi } from './app';

let root = '';
let api: AppApi = openAppApi();

withoutEnvironmentKeys();

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'app-api-'));
  const serve = createStaticFetch({
    api: createApi(new DatasetRegistry(join(root, 'data')), {
      astia: juvaAstia(),
      sshy: memorySshy({}),
      keyStore: memoryKeyStore()
    }),
    staticRoots: []
  });
  api = openAppApi({ fetch: serve, origin: 'http://localhost' });
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

test("a parish's church books are listed", async () => {
  const books = await api.churchBooks({ archiveId: JUVA });
  expect(books.map((b) => b.id)).toEqual(['juva-1', 'juva-2', 'juva-3']);
});

test('a Volume is removed', async () => {
  await api.removeVolume({ volumeId: '1' });
});

test("a refusal is the server's words", async () => {
  const refused = await api
    .setStorageCap({ cap: 3 })
    .catch((err: unknown) => (err instanceof ApiError ? err.message : err));
  expect(refused).toMatch(/^expected \{ cap \} of /u);
});

test('the key is kept and removed, never sent back', async () => {
  expect(await api.assistantKey()).toEqual({ source: null });
  expect(await api.setAssistantKey({ key: 'sk-test' })).toEqual({
    source: 'saved'
  });
  expect(await api.removeAssistantKey()).toEqual({ source: null });
});

test('the login at SSHY is tried, kept while SSHY is off, and never sent back', async () => {
  expect(await api.sshyLogin()).toEqual({ on: false, user: null });
  const refused = await api
    .setSshyLogin({ user: 'member', password: 'wrong' })
    .catch((err: unknown) => (err instanceof ApiError ? err.message : err));
  expect(refused).toBe("SSHY didn't accept the username and password.");
  expect(await api.sshyLogin()).toEqual({ on: false, user: null });
  expect(await api.setSshyLogin(SSHY_LOGIN)).toEqual({
    on: true,
    user: 'member'
  });
  expect(await api.turnSshy({ on: false })).toEqual({ on: false, user: null });
  expect(await api.turnSshy({ on: true })).toEqual({
    on: true,
    user: 'member'
  });
  expect(await api.removeSshyLogin()).toEqual({ on: true, user: null });
});

test('the default browser opens links until Settings chooses Safari', async () => {
  expect(await api.linkBrowser()).toBe('default');
  expect(await api.setLinkBrowser({ browser: 'safari' })).toBe('safari');
  expect(await api.linkBrowser()).toBe('safari');
});
