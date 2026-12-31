import type { Database } from 'bun:sqlite';
import { resolve } from 'node:path';

import { APP_OPERATIONS, OPERATIONS } from '@/shared/operations';
import type { DATASET_OPERATIONS } from '@/shared/operations/datasets';

import { assistantOperations } from './assistant/asking';
import type { AssistantDeps } from './assistant/asking';
import { claude } from './assistant/model';
import type { RunOperation } from './assistant/proposal';
import type { OtherDatasets } from './assistant/tree-view';
import type { Astia, DownloadOptions, Sshy } from './books';
import type { Changes, NewChange } from './changes/changes';
import { changeOperations } from './changes/operations';
import { claudeVision, openCitations } from './citations';
import type { VisionReaders } from './citations';
import { keyOperations, keyStatus } from './common/claude/key-operations';
import { isInside } from './common/inside';
import { settingsFileOf } from './common/install-settings';
import { systemKeyStore } from './common/key-store';
import type { KeyStore } from './common/key-store';
import { linkOperations } from './common/links';
import { handlerOf, serveOperations } from './common/operations';
import type { Handlers } from './common/operations';
import { bookOperations } from './datasets/book-operations';
import { copyOperations } from './datasets/copy-operations';
import { lifecycleRoutes } from './datasets/lifecycle-routes';
import { mediaDirOf, slugOf } from './datasets/registry';
import type { DatasetRegistry } from './datasets/registry';
import { openServices } from './datasets/services';
import type { DatasetServices } from './datasets/services';
import { syncOperations } from './datasets/sync-operations';
import { treeOperations } from './datasets/tree-operations';
import { factOperations } from './facts/operations';
import { noteOperations } from './notes/operations';
import {
  FOREVER,
  photoOperations,
  routeAddPhoto,
  routeMatchPhoto,
  thumbnail,
  warmThumbnails
} from './photos';
import { reminderOperations } from './reminders/operations';

const DATASET_RE = /^\/d\/(?<slug>[a-z0-9][a-z0-9_-]*)(?<rest>\/.*)?$/u;

interface ApiHandlers {
  routeApi: (req: Request, pathname: string) => Promise<Response | null>;
}

interface DatasetHandlers {
  // The services of the dataset. The assistant of another dataset reads them.
  services: DatasetServices;
  // The Changes of the dataset. The rest of the app writes into them.
  changes: Changes;
  route: (req: Request, rest: string) => Promise<Response | null>;
}

// Serves a file of the media folder of the dataset at `/media/<name>`, or its
// thumbnail at `/thumbs/<name>`. The browser keeps each file in its cache for
// all time, because its content gives its name. The exception is a thumbnail
// that the app could not make.
async function serveMedia(mediaDir: string, rest: string, thumb: boolean) {
  const prefix = thumb ? '/thumbs/' : '/media/';
  const rel = decodeURIComponent(rest.slice(prefix.length));
  const fullPath = resolve(mediaDir, rel);
  if (!isInside(mediaDir, fullPath)) {
    return new Response('forbidden', { status: 403 });
  }
  if (!(await Bun.file(fullPath).exists())) {
    return new Response('not found', { status: 404 });
  }
  const served = thumb ? await thumbnail(mediaDir, rel) : fullPath;
  // When the app could not make a thumbnail, it serves the whole file. The app
  // can make the thumbnail later.
  const kept = !thumb || served !== fullPath;
  return new Response(Bun.file(served), {
    headers: { 'Cache-Control': kept ? FOREVER : 'no-cache' }
  });
}

function createDatasetHandlers(
  services: DatasetServices,
  mediaDir: string,
  assistant: AssistantDeps & { others: OtherDatasets },
  copies: Handlers<typeof DATASET_OPERATIONS>
): DatasetHandlers {
  const { reminders, changes, facts, notes, photoFiles, scans } = services;
  const { photoVersions } = services;
  // The app also applies the Proposals of the assistant through them.
  const own = {
    ...treeOperations(services),
    ...factOperations(facts),
    ...noteOperations(notes),
    ...scans.operations,
    ...bookOperations(services),
    ...photoOperations(services),
    ...reminderOperations(reminders),
    ...changeOperations(changes),
    ...copies,
    ...syncOperations(services, assistant.others)
  };
  async function run(...[name, input]: Parameters<RunOperation>) {
    if (!Object.hasOwn(own, name)) throw new Error(`no operation ${name}`);
    return await handlerOf(own, name)(input, new AbortController().signal);
  }
  const operations = serveOperations(OPERATIONS, {
    ...own,
    ...assistantOperations(services, assistant, run)
  });
  return {
    services,
    changes,
    async route(req, rest) {
      if (rest.startsWith('/media/')) {
        return await serveMedia(mediaDir, rest, false);
      }
      if (rest.startsWith('/thumbs/')) {
        return await serveMedia(mediaDir, rest, true);
      }
      return (
        (await routeAddPhoto(req, photoFiles, rest)) ??
        (await routeMatchPhoto(req, photoVersions, rest)) ??
        (await operations(req, rest))
      );
    }
  };
}

export interface ApiOptions {
  // The Astia client. By default, it uses HTTP and keeps answers in the data
  // folder.
  astia?: Astia;
  // The store of the login at SSHY. Without it, the app forgets the login at the
  // end of the run.
  sshyLogin?: KeyStore;
  // The SSHY client. By default, it uses HTTP.
  sshy?: Sshy;
  // The folder for exports. By default, it is the Downloads folder of the user.
  exportDir?: string;
  // When true, each opened dataset asks Astia in the background for the data
  // that its references resolve against. It also makes the missing thumbnails
  // of its Photos.
  warmUp?: boolean;
  // The store of the API key of the assistant. By default, it is the credential
  // store of the system.
  keyStore?: KeyStore;
  // The model of the assistant for a key. By default, it is Claude.
  assistantModel?: AssistantDeps['model'];
  // The vision model of the Scan viewer. By default, it is Claude with the key
  // of the assistant.
  vision?: VisionReaders;
  // The pace of church book downloads from Astia. By default, the pace is slow.
  downloads?: DownloadOptions;
  // The folder picker of the app, for the offload folder. It is not set in a
  // browser.
  chooseFolder?: () => Promise<string | null>;
}

export function createApi(
  registry: DatasetRegistry,
  options: ApiOptions = {}
): ApiHandlers {
  const keyStore = options.keyStore ?? systemKeyStore('anthropic-api-key');
  const scans = openCitations(registry.root, {
    astia: options.astia,
    sshyLogin: options.sshyLogin,
    sshy: options.sshy,
    warmUp: options.warmUp,
    downloads: options.downloads,
    chooseFolder: options.chooseFolder,
    datasets: async () => await openDatasets(),
    changed,
    vision:
      options.vision ??
      claudeVision(async () =>
        (await keyStatus(keyStore)).source === null
          ? null
          : { apiKey: await keyStore.get() }
      )
  });
  // The map keeps the handlers by their Database. Only the registry closes and
  // replaces the Database of a dataset (for an import or a delete). The next
  // request then opens the new Database and gets new handlers.
  const handlersByDb = new WeakMap<Database, DatasetHandlers>();
  const appOperations = serveOperations(APP_OPERATIONS, {
    ...scans.operations,
    ...keyOperations(keyStore),
    ...linkOperations(settingsFileOf(registry.root))
  });
  const routeLifecycle = lifecycleRoutes(registry, {
    exportDir: options.exportDir,
    changed: changedIn
  });

  // Writes a Change into the dataset of the slug. It does not write into a
  // dataset that an older version built. An undo of the first import since then
  // puts such a dataset back.
  function changedIn(slug: string, change: NewChange) {
    const db = tryOpen(slug);
    if (db !== null) changed(db, change);
  }

  function changed(db: Database, change: NewChange) {
    handlersOf(db).changes.add(change);
  }

  async function openDatasets() {
    return (await registry.list())
      .filter((d) => d.outdated === null)
      .flatMap((d) => {
        const db = tryOpen(d.slug);
        return db === null ? [] : [db];
      });
  }

  function tryOpen(slug: string): Database | null {
    try {
      return registry.open(slug);
    } catch {
      return null;
    }
  }

  // The datasets other than the dataset of the slug. Its assistant can read
  // them. Outdated datasets are left out.
  function othersOf(slug: string): OtherDatasets {
    return {
      async list() {
        return (await registry.list())
          .filter((d) => d.slug !== slug && d.outdated === null)
          .map((d) => ({ slug: d.slug, name: d.displayName }));
      },
      open(other) {
        const db = other === slug ? null : tryOpen(other);
        return db === null ? null : handlersOf(db).services;
      }
    };
  }

  function handlersOf(db: Database) {
    let handlers = handlersByDb.get(db);
    if (handlers === undefined) {
      const mediaDir = mediaDirOf(db);
      const services = openServices(db, scans.forDataset(db), mediaDir);
      handlers = createDatasetHandlers(
        services,
        mediaDir,
        {
          keyStore,
          model: options.assistantModel ?? claude,
          others: othersOf(slugOf(db))
        },
        copyOperations({
          registry,
          slug: slugOf(db),
          tree: services.tree,
          changed: changedIn
        })
      );
      if (options.warmUp === true) {
        const names = services.photos.all().map((p) => p.path);
        void warmThumbnails(mediaDir, names);
      }
      handlersByDb.set(db, handlers);
    }
    return handlers;
  }

  function getHandlers(slug: string): DatasetHandlers | null {
    const db = tryOpen(slug);
    return db === null ? null : handlersOf(db);
  }

  return {
    async routeApi(req, pathname) {
      const lifecycle = await routeLifecycle(req, pathname);
      if (lifecycle !== null) return lifecycle;
      const shared =
        (await appOperations(req, pathname)) ??
        (await scans.route(req, pathname));
      if (shared !== null) return shared;
      const m = DATASET_RE.exec(pathname);
      if (m === null) return null;
      const slug = m.groups!.slug!;
      const rest = m.groups!.rest ?? '/';
      const handlers = getHandlers(slug);
      if (handlers === null) {
        return new Response('dataset not found', { status: 404 });
      }
      return await handlers.route(req, rest);
    }
  };
}

interface StaticFetchConfig {
  api: ApiHandlers;
  staticRoots: string[];
}

export function createStaticFetch(
  config: StaticFetchConfig
): (req: Request) => Promise<Response> {
  return async (req) => {
    const url = new URL(req.url);
    const api = await config.api.routeApi(req, url.pathname);
    if (api !== null) return api;

    let path = decodeURIComponent(url.pathname);
    const m = DATASET_RE.exec(path);
    if (m !== null) path = m.groups!.rest ?? '/';
    // index.html links its assets with relative paths. So the page at /d/<slug>
    // asks for them one level up, as /d/<asset>.
    else if (path.startsWith('/d/')) path = path.slice('/d'.length);
    if (path === '/') path = '/index.html';
    for (const root of config.staticRoots) {
      const file = Bun.file(`${root}${path}`);
      if (file.size > 0) return new Response(file);
    }
    return new Response('Not Found', { status: 404 });
  };
}
