// The import pipeline that the registry runs. It unpacks a GEDZIP and parses
// the GEDCOM. It changes a MyHeritage export and downloads its remote media.
// Then it ingests the media and writes the SQLite database of the new dataset.

import type { Database } from 'bun:sqlite';
import { rm } from 'node:fs/promises';

import { unpackGedzip } from '../gedcom/gedzip';
import { localPaths } from '../gedcom/media-refs';
import { childValue, findChild, parseGedcom } from '../gedcom/parser';
import type { GedNode } from '../gedcom/parser';
import { importGedcom } from './gedcom';
import type { ImportStats } from './gedcom';
import { ingest } from './media-ingest';
import { convertMyHeritage, isMyHeritageExport } from './myheritage';
import type { Downloader } from './myheritage';

// The number of unnamed archive files that the import log lists by name.
const UNNAMED_LISTED = 10;

function readGedcomVersion(roots: GedNode[]): string | null {
  const head = roots.find((r) => r.tag === 'HEAD');
  if (head === undefined) return null;
  const gedc = findChild(head, 'GEDC');
  if (gedc === undefined) return null;
  return childValue(gedc, 'VERS');
}

interface MyHeritageSummary {
  downloaded: number;
  urls: number;
  stripped: number;
  dropped: number;
  failed: number;
}

// The input of an import. It is the text of a GEDCOM, with no access to its
// local media. MyHeritage photos come from their URLs in all cases. Or it is a
// GEDZIP with a GEDCOM and its media.
export type ImportSource = { gedcom: string } | { gedzip: Uint8Array };

export interface ImportRequest {
  slug: string;
  // The readable name in the UI. It keeps the accents and case that the slug
  // drops. When it is not given, the slug is the name.
  displayName?: string;
  source: ImportSource;
  sourceFilename: string;
  // Fetches a MyHeritage photo. By default, it uses the network.
  download?: Downloader;
  log?: (msg: string) => void;
}

// The place of an import: a staged database and media folder, and new folders
// for its unpack and downloads. The import removes the new folders at the end.
// An import only makes a new dataset (ADR-0021).
interface ImportInto {
  db: Database;
  mediaDir: string;
  scratchDir: () => Promise<string>;
}

// Logs the standard lines that the database cannot keep yet (ADR-0013).
function reportUnstored(stats: ImportStats, log: (msg: string) => void) {
  if (stats.unstored.length === 0) return;
  const listed = stats.unstored.map((u) => `${u.path} ×${u.count}`).join(', ');
  log(`Not stored: ${listed}`);
}

// Every FILE of the GEDCOM, at any position. The app reads only some of them,
// but an archive file with a FILE that names it is not unnamed.
function fileValues(nodes: GedNode[]): string[] {
  return nodes.flatMap((n) => [
    ...(n.tag === 'FILE' && n.value !== undefined ? [n.value] : []),
    ...fileValues(n.children)
  ]);
}

// Logs the files of the archive that no FILE names, so the import does not use
// them.
function reportUnnamed(
  files: string[],
  roots: GedNode[],
  log: (msg: string) => void
) {
  const named = new Set(fileValues(roots).flatMap(localPaths));
  const unnamed = files.filter((f) => !named.has(f));
  if (unnamed.length === 0) return;
  const listed = unnamed.slice(0, UNNAMED_LISTED).join(', ');
  const more =
    unnamed.length > UNNAMED_LISTED ? `, … (${unnamed.length} in all)` : '';
  log(`Not imported, as no FILE names them: ${listed}${more}`);
}

// The GEDCOM text of the source. The media of a GEDZIP are unpacked into `dir`
// and listed by their archive names.
async function readSource(
  source: ImportSource,
  dir: string,
  log: (msg: string) => void
) {
  if ('gedcom' in source) return { text: source.gedcom, archived: [] };
  log('Unpacking GEDZIP…');
  const { text, files } = await unpackGedzip(source.gedzip, dir);
  return { text, archived: files };
}

// Builds the import into `into` and gives the import stats. The registry writes
// its meta and commits it, or discards it when this function throws.
export async function buildImport(into: ImportInto, req: ImportRequest) {
  const log = req.log ?? (() => undefined);
  // The source folder of the media: the unpack folder of a GEDZIP, or null for
  // a bare GEDCOM. Then the local media refs of a bare GEDCOM resolve as
  // "missing", not as files in the cwd. The photos of a MyHeritage export go
  // into their own folder.
  let unpacked: string | null = null;
  let photoStaging: string | null = null;
  try {
    unpacked = await into.scratchDir();
    let sourceDir = unpacked;
    const { text, archived } = await readSource(req.source, unpacked, log);

    log('Parsing GEDCOM…');
    const roots = parseGedcom(text);
    reportUnnamed(archived, roots, log);
    let myheritage: MyHeritageSummary | null = null;

    if (isMyHeritageExport(roots)) {
      photoStaging = await into.scratchDir();
      const conv = await convertMyHeritage(roots, {
        stagingDir: photoStaging,
        download: req.download,
        log
      });
      sourceDir = photoStaging;
      myheritage = {
        downloaded: conv.downloaded,
        urls: conv.urls,
        stripped: conv.stripped,
        dropped: conv.dropped,
        failed: conv.failed.length
      };
    }

    log('Processing media…');
    const ingestResult = await ingest({
      roots,
      sourceDir,
      targetDir: into.mediaDir,
      log
    });

    log('Writing database…');
    const stats = importGedcom(
      into.db,
      roots,
      (rel) => ingestResult.resolved.get(rel) ?? null
    );
    reportUnstored(stats, log);

    return {
      stats,
      skipped: ingestResult.skipped,
      myheritage,
      gedcomVersion: readGedcomVersion(roots)
    };
  } finally {
    await Promise.all(
      [unpacked, photoStaging]
        .filter((dir) => dir !== null)
        .map((dir) => rm(dir, { recursive: true, force: true }))
    );
  }
}
