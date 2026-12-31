import { resolve } from 'node:path';

import { serveInBrowser } from './browser';
import { systemKeyStore } from './common/key-store';
import { seedDemo } from './datasets/demo';
import { DatasetRegistry } from './datasets/registry';

// The data/ folder of the checkout, unless SUKULINJA_DATA names another folder.
// An example is a copy of ~/Library/Application Support/Sukulinja/data of the
// installed app, which is different from this folder.
const registry = new DatasetRegistry(
  resolve(process.env.SUKULINJA_DATA ?? 'data')
);
await seedDemo(registry, resolve('resources/demo/bourbon.gdz'));
void registry.sweepStaging();
const server = serveInBrowser(registry, {
  warmUp: true,
  sshyLogin: systemKeyStore('sshy-login'),
  hmr: true
});

console.log(`sukulinja dev → ${server.url.toString()}`);
