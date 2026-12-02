// Test support: the Dataset API over the server of the app, in-process. So the
// routes and answers that the client expects, and the app state that writes the
// dataset, use the rules of the server, not a copy of them. There is one
// dataset, "juva", from the given GEDCOM, in its own folder. Astia answers from
// memory.

import type { Database } from 'bun:sqlite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { OPERATIONS } from '@/common/operations';
import type { Model } from '@/server/assistant/model';
import type { MemoryAstia } from '@/server/citations/testing';
import { memoryKeyStore } from '@/server/claude/key';
import { DatasetRegistry } from '@/server/datasets/registry';
import { parseGedcom } from '@/server/gedcom/parser';
import { importGedcom } from '@/server/import/gedcom';
import { createApi, createStaticFetch } from '@/server/server';

import { openDatasetApi } from './';

export const ORIGIN = 'http://localhost';
const SLUG = 'juva';

interface ServedOptions {
  // Writes into the dataset and its media folder before the server starts.
  seed?: (staging: { db: Database; mediaDir: string }) => Promise<void> | void;
  // Answers the turns of the assistant.
  assistant?: Model;
}

// The operation of a request to the dataset, by the path of its URL.
function operationOf(path: string) {
  const prefix = `/d/${SLUG}/api/`;
  if (!path.startsWith(prefix)) return null;
  const name = path.slice(prefix.length);
  return name in OPERATIONS ? name : null;
}

export async function servedDataset(
  gedcom: string,
  astia: MemoryAstia,
  { seed, assistant }: ServedOptions = {}
) {
  const root = await mkdtemp(join(tmpdir(), 'served-'));
  const registry = new DatasetRegistry(join(root, 'data'));
  const staging = await registry.createStaging(SLUG);
  importGedcom(staging.db, parseGedcom(gedcom), () => null);
  await seed?.(staging);
  await staging.commit();

  // The name of every operation that the client called on the server. This
  // includes answered and refused calls. In both cases, the server read the
  // route and its input.
  const asked = new Set<string>();

  // The server over `over`, and its client.
  function servedOver(over: MemoryAstia) {
    const answer = createStaticFetch({
      api: createApi(registry, {
        astia: over,
        keyStore: memoryKeyStore('sk-test'),
        ...(assistant === undefined ? {} : { assistantModel: () => assistant })
      }),
      staticRoots: []
    });
    async function serve(req: Request) {
      const name = operationOf(new URL(req.url).pathname);
      if (name !== null) asked.add(name);
      return await answer(req);
    }
    const api = openDatasetApi(SLUG, { fetch: serve, origin: ORIGIN });
    return { api, serve };
  }

  return {
    ...servedOver(astia),
    servedOver,
    asked,
    // The stored dataset.
    db: () => registry.open(SLUG),
    async close() {
      await rm(root, { recursive: true, force: true });
    }
  };
}
