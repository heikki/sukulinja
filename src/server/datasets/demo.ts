// The demo of a new data folder: the House of Bourbon sample. The app imports
// it from its GEDZIP as an upload, so the current code always builds it. The
// app adds it one time for each data folder, and only to a folder with no
// datasets. A marker records this. So a delete of the demo never brings it
// back. A reset that keeps the Page pins and caches (scripts/reset-install.sh)
// removes the marker, so the demo comes again. When an older version built the
// demo, the app deletes it and imports it again.

import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

import type { DatasetRegistry } from './registry';

const MARKER = '.demo-offered';
const SLUG = 'bourbon';
const SOURCE_FILENAME = 'bourbon.gdz';

async function importDemo(registry: DatasetRegistry, gedzipPath: string) {
  try {
    await registry.import({
      slug: SLUG,
      displayName: 'Bourbon',
      source: { gedzip: await Bun.file(gedzipPath).bytes() },
      sourceFilename: SOURCE_FILENAME
    });
  } catch (err) {
    console.error('Importing the demo failed:', err);
  }
}

// True when the dataset of the demo slug is the demo, and an older version
// built it. Only the app has its GEDZIP for a new import.
function isOutdatedDemo(registry: DatasetRegistry) {
  const info = registry.info(SLUG);
  return info?.outdated === 'older' && info.sourceFilename === SOURCE_FILENAME;
}

export async function seedDemo(registry: DatasetRegistry, gedzipPath: string) {
  if (isOutdatedDemo(registry)) {
    await registry.delete(SLUG);
    await importDemo(registry, gedzipPath);
    return;
  }
  const marker = join(registry.root, MARKER);
  if (existsSync(marker)) return;
  await mkdir(registry.root, { recursive: true });
  // The marker comes first, so the next launch does not try a failed import
  // again.
  await Bun.write(marker, '');
  if ((await registry.list()).length > 0) return;
  await importDemo(registry, gedzipPath);
}
