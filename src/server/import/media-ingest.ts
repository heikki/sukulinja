import { mkdir } from 'node:fs/promises';
import { extname, resolve } from 'node:path';

import { storeMediaFile } from '@/server/common/database/media-files';
import { isInside } from '@/server/common/inside';
import { localPaths, storedPaths } from '@/server/gedcom/media-refs';
import type { GedNode } from '@/server/gedcom/parser';

import { runPool } from './pool';

// Each worker reads a whole file into memory for its hash. So the number of
// open files stays well below the file-handle limit of the system, and the
// memory use has a limit.
const DEFAULT_CONCURRENCY = 8;

type SkipReason = 'absolute' | 'missing';

interface IngestSkipped {
  originalRelpath: string;
  reason: SkipReason;
}

interface IngestResult {
  resolved: Map<string, string>;
  skipped: IngestSkipped[];
}

interface IngestInput {
  roots: GedNode[];
  sourceDir: string;
  targetDir: string;
  concurrency?: number;
  log?: (msg: string) => void;
}

async function storeFile(
  sourceAbsPath: string,
  targetDir: string
): Promise<string> {
  const bytes = new Uint8Array(await Bun.file(sourceAbsPath).arrayBuffer());
  return await storeMediaFile(bytes, extname(sourceAbsPath), targetDir);
}

const WIN_ABS_RE = /^[A-Za-z]:[\\/]/u;

// The file under `sourceDir` that these FILEs name, if it exists. A FILE that
// goes out of `sourceDir` names nothing. An uploaded GEDCOM must not copy files
// from other places on the disk into a dataset.
async function existing(sourceDir: string, relpaths: string[]) {
  const inside = relpaths
    .flatMap(localPaths)
    .map((path) => resolve(sourceDir, path))
    .filter((abs) => isInside(sourceDir, abs));
  const found = await Promise.all(
    inside.map(async (abs) => await Bun.file(abs).exists())
  );
  return inside.find((_, i) => found[i] === true) ?? null;
}

export async function ingest(input: IngestInput): Promise<IngestResult> {
  // The files that the GEDCOM import (import/gedcom.ts) keeps. So every copied
  // file gets a media row.
  const refs = storedPaths(input.roots);
  const resolved = new Map<string, string>();
  const skipped: IngestSkipped[] = [];
  if (refs.length === 0) return { resolved, skipped };

  await mkdir(input.targetDir, { recursive: true });

  const seen = new Set<string>();
  const sourceToRelpaths = new Map<string, string[]>();
  for (const relpath of refs) {
    if (seen.has(relpath)) continue;
    seen.add(relpath);
    if (relpath.startsWith('/') || WIN_ABS_RE.test(relpath)) {
      skipped.push({ originalRelpath: relpath, reason: 'absolute' });
      continue;
    }
    const sourceAbsPath = resolve(input.sourceDir, relpath);
    let arr = sourceToRelpaths.get(sourceAbsPath);
    if (arr === undefined) {
      arr = [];
      sourceToRelpaths.set(sourceAbsPath, arr);
    }
    arr.push(relpath);
  }

  const log = input.log ?? (() => undefined);
  const entries = [...sourceToRelpaths.entries()];
  log(`Storing ${entries.length} media files…`);
  let done = 0;
  await runPool(
    entries,
    input.concurrency ?? DEFAULT_CONCURRENCY,
    async ([, relpaths]) => {
      const source = await existing(input.sourceDir, relpaths);
      if (source === null) {
        for (const r of relpaths) {
          skipped.push({ originalRelpath: r, reason: 'missing' });
        }
      } else {
        const name = await storeFile(source, input.targetDir);
        for (const r of relpaths) resolved.set(r, name);
      }
      done += 1;
      if (done % 25 === 0 || done === entries.length) {
        log(`Stored ${done}/${entries.length} media files`);
      }
    }
  );

  return { resolved, skipped };
}
