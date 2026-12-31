// The app for an e2e test. It serves a headless Chromium from its own empty
// data folder, and nothing goes outside this machine. Astia answers from
// fixtureAstia. Claude answers from the script of the test, and without a
// script the assistant has no key. Exports go to a folder next to the data
// folder. The models always come from the test, because a key in the
// environment must not reach Claude from a test.

import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { chromium } from 'playwright';
import type { Browser, Page } from 'playwright';

import type { ModelAnswer } from '@/server/assistant/model';
import { scripted } from '@/server/assistant/testing';
import type { DownloadOptions } from '@/server/books';
import type { MemoryAstia, MemorySshy } from '@/server/books/testing';
import { serveInBrowser } from '@/server/browser';
import type { VisionReaders } from '@/server/citations';
import { memoryKeyStore } from '@/server/common/key-store';
import { DatasetRegistry } from '@/server/datasets/registry';

import { fixtureAstia, fixtureSshy } from './astia';

interface App {
  page: Page;
  // The folders of the datasets and the exports of the app. The close removes
  // both.
  dataDir: string;
  exportDir: string;
  astia: MemoryAstia;
  sshy: MemorySshy;
  close: () => Promise<void>;
}

let launched: Promise<Browser> | null = null;

// One Chromium for the run, with each app in its own window. With
// SUKULINJA_E2E_HEADED set, its windows show, with a short pause between steps.
// So a person can watch a test run. SUKULINJA_E2E_CHANNEL names an installed
// browser in place of the Chromium of Playwright. The CI uses the Chrome of its
// runner, so it does not install Chromium.
async function sharedBrowser() {
  const headed = process.env.SUKULINJA_E2E_HEADED !== undefined;
  const channel = process.env.SUKULINJA_E2E_CHANNEL;
  launched ??= chromium.launch({
    ...(headed ? { headless: false, slowMo: 200 } : {}),
    ...(channel === undefined ? {} : { channel })
  });
  return await launched;
}

interface AppOptions {
  // The answers of Claude to the assistant, in order. With this, a key is set.
  assistant?: ModelAnswer[];
  // The reader of the scans for Vision Match. With this, a key is set.
  vision?: VisionReaders;
  // The pace of the downloads. The default is one Image each second.
  downloads?: DownloadOptions;
}

async function noVision(): ReturnType<VisionReaders> {
  return await Promise.reject(new Error('no vision model in this test'));
}

async function openApp({
  assistant,
  vision,
  downloads
}: AppOptions = {}): Promise<App> {
  const root = await mkdtemp(join(tmpdir(), 'sukulinja-e2e-'));
  const dataDir = join(root, 'data');
  const exportDir = join(root, 'exports');
  await mkdir(exportDir);
  // The folder that the folder picker of the app gives, as if a person chose
  // it.
  const offloadDir = join(root, 'offload');
  await mkdir(offloadDir);
  const { model } = scripted(assistant ?? []);
  const astia = await fixtureAstia();
  const sshy = await fixtureSshy();
  const server = serveInBrowser(new DatasetRegistry(dataDir), {
    astia,
    sshy,
    keyStore: memoryKeyStore(
      assistant === undefined && vision === undefined ? null : 'sk-e2e'
    ),
    assistantModel: () => model,
    vision: vision ?? noVision,
    exportDir,
    downloads,
    chooseFolder: async () => await Promise.resolve(offloadDir)
  });
  const context = await (
    await sharedBrowser()
  ).newContext({
    colorScheme: 'dark',
    viewport: { width: 1280, height: 800 }
  });
  const page = await context.newPage();
  // A step that waits longer than this failed, because nothing here is slow.
  page.setDefaultTimeout(5000);
  // While a write is not done, the app is busy. Before each step, Playwright
  // waits for the end of the busy state. So a step does not act on old data.
  await page.addLocatorHandler(
    page.locator('sl-app[aria-busy="true"]'),
    async () => {
      await Promise.resolve();
    }
  );
  await page.goto(server.url.toString());
  return {
    page,
    dataDir,
    exportDir,
    astia,
    sshy,
    async close() {
      await context.close();
      await server.stop(true);
      await rm(root, { recursive: true, force: true });
    }
  };
}

// Saves a screenshot of the current page for a person, into the folder of
// SUKULINJA_E2E_SHOTS. Without that variable, it saves nothing.
export async function shot(page: Page, name: string) {
  const dir = process.env.SUKULINJA_E2E_SHOTS;
  if (dir === undefined) return;
  await page.screenshot({ path: join(dir, `${name}.png`) });
}

// Runs `steps` in its own app, and closes the app after any result.
export async function withApp(
  steps: (app: App) => Promise<void>,
  options: AppOptions = {}
) {
  const app = await openApp(options);
  try {
    await steps(app);
  } finally {
    await app.close();
  }
}

export async function closeBrowser() {
  const browser = launched;
  launched = null;
  await (await browser)?.close();
}
