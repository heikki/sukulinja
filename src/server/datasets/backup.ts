// A copy of the current database of a dataset, before the app applies a large
// Proposal (ADR-0025). The copy is `backups/<time>.sqlite` next to the
// database. It is the whole database with the Changes, but not the media
// folder, because no Proposal changes it. To restore a copy, replace db.sqlite
// with it while the app is closed.

import type { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

// Copies the database into its backups folder and gives the path.
export function backUp(db: Database, now = new Date()) {
  const dir = join(dirname(db.filename), 'backups');
  mkdirSync(dir, { recursive: true });
  const stamp = now.toISOString().replace(/[:.]/gu, '-');
  const path = join(dir, `${stamp}.sqlite`);
  db.prepare('VACUUM INTO ?').run(path);
  return path;
}
