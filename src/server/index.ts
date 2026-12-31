import { dirname, join, resolve } from 'node:path';

import Electrobun, {
  ApplicationMenu,
  BrowserWindow,
  Utils
} from 'electrobun/main';

import { trusted } from '@/shared/trusted';

import { focusWebview } from './app/focus-webview';
import { DATASET_PATH_RE, lastViewRoute, reopenAt } from './app/last-view';
import { enterUrl, newWindowKey, windowOnly } from './app/window-only';
import {
  loadLastView,
  loadWindowFrame,
  saveLastView,
  saveWindowFrame
} from './app/window-state';
import { settingsFileOf } from './common/install-settings';
import { systemKeyStore } from './common/key-store';
import { linkBrowser, openCommand } from './common/links';
import { seedDemo } from './datasets/demo';
import { DatasetRegistry } from './datasets/registry';
import { createApi, createStaticFetch } from './server';

const resourcesDir = resolve(dirname(process.argv0), '..', 'Resources');
const viewsDir = join(resourcesDir, 'app', 'views', 'app');

let isDev = false;
try {
  const versionInfo = trusted<{ channel?: string }>(
    await Bun.file(join(resourcesDir, 'version.json')).json()
  );
  isDev = versionInfo.channel === 'dev';
} catch {
  // ignore
}

// The .app of a dev build is inside <projectRoot>/build/dev-<arch>/.... So it
// goes back up and shares the data folder of the checkout with `bun dev`. An
// installed app has no checkout. It keeps its datasets in its own Application
// Support folder, which has the name of the app. It does not use
// Utils.paths.userData, which is <bundle id>/<channel> and which Electrobun
// also uses for its files.
const supportDir = join(Utils.paths.appData, 'Sukulinja');
const dataDir = isDev
  ? join(resolve(resourcesDir, '..', '..', '..', '..', '..'), 'data')
  : join(supportDir, 'data');
// state.json is next to the data folder of the installed app. A dev build keeps
// its state.json in the data folder of the checkout. Git ignores that folder,
// and the registry reads only the folders in it.
const stateDir = isDev ? dataDir : supportDir;

// A first launch gets the bundled demo, so the app has data to show.
const registry = new DatasetRegistry(dataDir);
await seedDemo(registry, join(resourcesDir, 'app', 'demo', 'bourbon.gdz'));
void registry.sweepStaging();
// Each opened dataset gets the Astia lists before it needs them.
const api = createApi(registry, {
  warmUp: true,
  sshyLogin: systemKeyStore('sshy-login'),
  chooseFolder
});

// The macOS folder picker for the offload folder. It gives the chosen folder,
// or null after a cancel.
async function chooseFolder() {
  const chosen = await Utils.openFileDialog({
    startingFolder: '/Volumes',
    allowedFileTypes: '*',
    canChooseFiles: false,
    canChooseDirectory: true,
    allowsMultipleSelection: false
  });
  return chosen.find((path) => path !== '') ?? null;
}
// Only the window of the app gets access. See windowOnly.
const windowKey = newWindowKey();
const fetch = windowOnly(
  windowKey,
  lastViewRoute(
    (view) => {
      saveLastView(stateDir, view);
    },
    createStaticFetch({ api, staticRoots: [viewsDir] })
  )
);
// A GEDCOM import streams progress while photos download. The idle timeout is
// at its maximum, so a quiet time between downloads does not close the
// connection.
const server = Bun.serve({
  hostname: '127.0.0.1',
  port: 0,
  idleTimeout: 255,
  fetch,
  // Electrobun runs this file in a Worker. An error thrown out of `fetch` ends
  // the Worker. Then the window stays open with no server, and the next event
  // from the webview stops the whole app. So a bug only answers its one request
  // with an error.
  error(err) {
    console.error(err);
    return new Response('Internal Server Error', { status: 500 });
  }
});

// Only macOS can hide the app. On other systems, the menu of the app has only
// Quit.
const hideItems =
  process.platform === 'darwin'
    ? ([
        { role: 'hide', accelerator: 'CmdOrCtrl+H' },
        { role: 'hideOthers', accelerator: 'Alt+CmdOrCtrl+H' },
        { role: 'showAll' },
        { type: 'divider' }
      ] as const)
    : [];

ApplicationMenu.setApplicationMenu([
  {
    label: 'Sukulinja',
    submenu: [
      ...hideItems,
      {
        label: 'Quit Sukulinja',
        action: 'quit',
        accelerator: 'CmdOrCtrl+Q'
      }
    ]
  },
  // These items are necessary. On macOS, the text-editing shortcuts are key
  // equivalents that go through the application menu. Without these items,
  // Cmd+A, Cmd+C and the other shortcuts never reach the field editor of the
  // webview. The roles map to NSResponder selectors and act on the first
  // responder. Electrobun sets no default accelerators, so each item gives its
  // accelerator.
  {
    label: 'Edit',
    submenu: [
      { role: 'undo', accelerator: 'CmdOrCtrl+Z' },
      { role: 'redo', accelerator: 'Shift+CmdOrCtrl+Z' },
      { type: 'divider' },
      { role: 'cut', accelerator: 'CmdOrCtrl+X' },
      { role: 'copy', accelerator: 'CmdOrCtrl+C' },
      { role: 'paste', accelerator: 'CmdOrCtrl+V' },
      { type: 'divider' },
      { role: 'selectAll', accelerator: 'CmdOrCtrl+A' }
    ]
  },
  {
    label: 'Window',
    submenu: [
      { role: 'minimize', accelerator: 'CmdOrCtrl+M' },
      { role: 'close', accelerator: 'CmdOrCtrl+W' }
    ]
  }
]);

interface ElectrobunEvent {
  data?: { action?: string; detail?: string | { url?: string } };
}

// Electrobun gives the action in `event.data`, not in the standard CustomEvent
// `event.detail`.
ApplicationMenu.on('application-menu-clicked', (event: unknown) => {
  const action = trusted<ElectrobunEvent>(event).data?.action ?? '';
  if (action === 'quit') process.exit(0);
});

// The window opens again on its last page. See reopenAt.
const reopen = reopenAt(
  loadLastView(stateDir),
  (slug) => registry.info(slug)?.outdated === null
);
if (reopen === null) saveLastView(stateDir, null);

const savedFrame = loadWindowFrame(stateDir);
const win = new BrowserWindow({
  title: 'Sukulinja',
  url: enterUrl(server.url, windowKey, reopen ?? '/'),
  frame: savedFrame ?? { x: 100, y: 100, width: 1200, height: 800 }
});
// The constructor reads `frame` as the content area and adds the title bar on
// top. But getFrame, which gives the saved value, gives the whole window.
// setFrame also takes the whole window. Without this call, the window would
// grow by one title bar on every launch.
if (savedFrame !== null) {
  win.setFrame(savedFrame.x, savedFrame.y, savedFrame.width, savedFrame.height);
}
// The call waits for the page, because the window refuses the webview before
// that.
win.webview.on('dom-ready', () => {
  focusWebview(win);
});

// A target=_blank link (a source record or a scan) opens in the web browser,
// because the webview cannot open its own windows. Settings chooses the
// default browser or Safari. Electrobun also
// sends a ⌘-click on any link here. A ⌘-click on a page of the app stays in the
// window, so the local server does not open in the browser.
Electrobun.events.on('new-window-open', (event: unknown) => {
  const detail = trusted<ElectrobunEvent>(event).data?.detail;
  const url = typeof detail === 'string' ? detail : detail?.url;
  if (url === undefined || !/^https?:/.test(url)) return;
  if (new URL(url).origin === server.url.origin) win.webview.loadURL(url);
  else void openLink(url);
});

async function openLink(url: string) {
  const command = openCommand(
    url,
    await linkBrowser(settingsFileOf(registry.root))
  );
  if (command === null) Utils.openExternal(url);
  else Bun.spawn(command);
}

// The window title names the current dataset, or the app on the chooser. Each
// move between them loads a full page, so each move comes here.
function windowTitle(url: string) {
  const slug = DATASET_PATH_RE.exec(new URL(url).pathname)?.groups?.slug;
  if (slug === undefined) return 'Sukulinja';
  return registry.info(slug)?.displayName ?? slug;
}
win.webview.on('did-navigate', (event: unknown) => {
  const url = trusted<ElectrobunEvent>(event).data?.detail;
  if (typeof url !== 'string') return;
  win.setTitle(windowTitle(url));
});

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function debouncedSave() {
  if (saveTimer !== null) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveWindowFrame(stateDir, win.getFrame());
  }, 500);
}

win.on('move', debouncedSave);
win.on('resize', debouncedSave);
