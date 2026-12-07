// The MyHeritage GEDCOM converter. It replaces the old standalone fix.py.
//
// A raw MyHeritage 5.5.1 export names every image with an `mhcache.com` URL.
// The token of the URL changes with every export. The export also has much
// private MyHeritage data. It marks face rectangles with a private `2 _POSITION
// x1 y1 x2 y2` tag that no other app knows. This module changes such an export
// in place, so the media ingest and the GEDCOM import can read it:
//
// - It changes the photos under the made-up "Unassociated photos" person into
//   OBJE records with no pointer to them. These are Photos with no link, not a
//   person in the tree.
// - It gathers every image into a staging folder. It copies an image from the
//   earlier import of the dataset when it exists there, else it downloads it.
//   It changes the FILE value to the name of the photo. A failed download keeps
//   the remote URL, so the next run tries it again.
// - It drops the OBJE blocks of face cutouts and profile photos. Each person
//   keeps the parent photo with their face rectangle, which becomes a CROP.
// - It removes the private MyHeritage data and the empty leaves after it.
// - It moves the FORM of each OBJE under its FILE as a MIME type. It changes
//   `_POSITION x1 y1 x2 y2` to a standard `CROP { TOP, LEFT, WIDTH, HEIGHT }`.
// - It cites a baptism index entry by its bare number, for every citation.
// - It drops the empty event that tells that the kind of a couple is unknown.

import { createHash } from 'node:crypto';
import { mkdir, rename, rm } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { BAPTISM_COLLECTION, collectionOf } from '@/server/citations';
import { mimeOf } from '@/server/gedcom/media-refs';
import { findChild, findChildren } from '@/server/gedcom/parser';
import type { GedNode } from '@/server/gedcom/parser';

import { runPool } from './pool';

const REFERER = 'https://www.myheritage.com/';
const UA = 'Mozilla/5.0';
// The time limit of one attempt. mhcache.com limits bursts in this way: it
// accepts the connection and sends headers, then stops the body. So the worker
// must have a hard timeout, even when the body read ignores an abort.
const TIMEOUT_MS = 20_000;
const RETRIES = 1;
const DEFAULT_CONCURRENCY = 4;

// The key is `<level>\t<tag>`, because the same tag has different meanings at
// different levels. So each drop is for one level, as the (level, tag) keys of
// fix.py were.
const DROP_TAGS = new Set([
  '1\t_UPD',
  '1\t_TYPE',
  '1\t_MEDI',
  '2\t_ALBUM',
  '2\t_FILESIZE',
  '2\t_PERSONALPHOTO',
  '2\tEMAIL',
  // These have a meaning only while their sibling cutout OBJE exists, and the
  // converter removes the cutouts.
  '2\t_PRIM_CUTOUT',
  '2\t_PARENTPHOTO',
  '2\t_PHOTO_RIN'
]);

// It holds the photos with no Tag, and it is not a person in the tree.
const UNASSOCIATED_PHOTOS_XREF = '@I88888888@';

// The transforms below go through the children arrays recursively. They set the
// `.children` of each loop variable, not of a function parameter. So the eslint
// rule no-param-reassign accepts them, and they still change the tree of the
// caller.

// A profile photo does not tell its origin.
function isCutout(obje: GedNode): boolean {
  return obje.children.some(
    (c) =>
      (c.tag === '_CUTOUT' || c.tag === '_PERSONALPHOTO') && c.value === 'Y'
  );
}

function shiftLevels(node: GedNode, by: number): GedNode {
  return {
    ...node,
    level: node.level + by,
    children: node.children.map((c) => shiftLevels(c, by))
  };
}

// Removes the "Unassociated photos" person. Each of its OBJEs becomes a
// separate record with no pointer to it. Run this after the drop of the private
// MyHeritage tags, because their keys use their level under a person.
export function unparkUnassociatedPhotos(roots: GedNode[]) {
  const i = roots.findIndex(
    (r) => r.tag === 'INDI' && r.xref === UNASSOCIATED_PHOTOS_XREF
  );
  if (i === -1) return 0;
  const taken = new Set(roots.map((r) => r.xref));
  let n = 0;
  function nextXref(): string {
    n += 1;
    const xref = `@U${n}@`;
    return taken.has(xref) ? nextXref() : xref;
  }
  const records = findChildren(roots[i]!, 'OBJE').map((obje) => ({
    ...shiftLevels(obje, -1),
    xref: nextXref()
  }));
  roots.splice(i, 1, ...records);
  return records.length;
}

export function stripCutouts(roots: GedNode[]) {
  let removed = 0;
  function visit(children: GedNode[]): GedNode[] {
    const kept: GedNode[] = [];
    for (const c of children) {
      if (c.tag === 'OBJE' && isCutout(c)) {
        removed += 1;
        continue;
      }
      c.children = visit(c.children);
      kept.push(c);
    }
    return kept;
  }
  for (const r of roots) r.children = visit(r.children);
  return removed;
}

export function dropTags(roots: GedNode[], dropSet: Set<string>) {
  let dropped = 0;
  function visit(children: GedNode[]): GedNode[] {
    const kept: GedNode[] = [];
    for (const c of children) {
      if (dropSet.has(`${c.level}\t${c.tag}`)) {
        dropped += 1;
        continue;
      }
      c.children = visit(c.children);
      kept.push(c);
    }
    return kept;
  }
  for (const r of roots) r.children = visit(r.children);
  return dropped;
}

// MyHeritage writes `_DATE` and `_PLACE` in the link to a photo. The import
// keeps them there as the date and the place of the Photo (ADR-0047). The
// same tags under another structure have no meaning for the app.
export function dropLooseDates(roots: GedNode[]) {
  let dropped = 0;
  for (const holder of roots.flatMap((r) => r.children)) {
    if (holder.tag === 'OBJE') continue;
    const kept = holder.children.filter(
      (c) => c.tag !== '_DATE' && c.tag !== '_PLACE'
    );
    dropped += holder.children.length - kept.length;
    holder.children = kept;
  }
  return dropped;
}

export function pruneEmptyLeaves(roots: GedNode[]) {
  let pruned = 0;
  function visit(children: GedNode[]): GedNode[] {
    const kept: GedNode[] = [];
    for (const c of children) {
      c.children = visit(c.children);
      if (
        (c.value === undefined || c.value === '') &&
        c.children.length === 0
      ) {
        pruned += 1;
      } else {
        kept.push(c);
      }
    }
    return kept;
  }
  for (const r of roots) r.children = visit(r.children);
  return pruned;
}

function leaf(level: number, tag: string, value: string): GedNode {
  return { level, tag, value, children: [] };
}

function transformObje(obje: GedNode): void {
  const file = findChild(obje, 'FILE');
  if (file === undefined) return;

  const form = findChild(obje, 'FORM');
  if (form !== undefined) {
    obje.children.splice(obje.children.indexOf(form), 1);
    form.level = file.level + 1;
    form.value = mimeOf(form.value ?? null) ?? undefined;
    file.children.unshift(form);
  }

  const place = findChild(obje, '_PLACE');
  if (place !== undefined) place.tag = '_PLAC';

  const position = findChild(obje, '_POSITION');
  if (position === undefined) return;
  const nums = (position.value ?? '')
    .split(/\s+/u)
    .filter((s) => s !== '')
    .map(Number);
  if (nums.length !== 4 || !nums.every(Number.isInteger)) return;
  const [x1, y1, x2, y2] = nums as [number, number, number, number];
  const cl = file.level + 1;
  file.children.push({
    level: cl,
    tag: 'CROP',
    children: [
      leaf(cl + 1, 'TOP', String(y1)),
      leaf(cl + 1, 'LEFT', String(x1)),
      leaf(cl + 1, 'WIDTH', String(x2 - x1)),
      leaf(cl + 1, 'HEIGHT', String(y2 - y1))
    ]
  });
  obje.children.splice(obje.children.indexOf(position), 1);
}

export function transformObjes(roots: GedNode[]): void {
  function walk(node: GedNode): void {
    if (node.tag === 'OBJE') transformObje(node);
    for (const c of node.children) walk(c);
  }
  for (const r of roots) walk(r);
}

// The MyHeritage baptism index gives a number to each entry. Each person in the
// entry gets their own address: the number with "-" for the child, or "-F" or
// "-M" for a parent. Sometimes the address also has the site (`s`) and the
// person in the tree (`indId`). Older exports give everyone the bare number,
// which opens the same entry. With the bare number, every Citation of the entry
// is of one reference. So a Conversion on one is on all.
function entryPage(page: string) {
  if (collectionOf(page) !== BAPTISM_COLLECTION || !URL.canParse(page)) {
    return page;
  }
  const url = new URL(page);
  const item = url.searchParams.get('itemId');
  if (item === null) return page;
  url.searchParams.set('itemId', item.replace(/-[A-Z]*$/u, ''));
  url.searchParams.delete('s');
  url.searchParams.delete('indId');
  return url.href;
}

export function plainEntryPages(roots: GedNode[]) {
  function visit(children: GedNode[]) {
    for (const c of children) {
      if (c.tag === 'PAGE' && c.value !== undefined) {
        c.value = entryPage(c.value);
      }
      visit(c.children);
    }
  }
  visit(roots);
}

export function collectFileUrls(roots: GedNode[]) {
  const seen = new Set<string>();
  const out: string[] = [];
  function walk(n: GedNode): void {
    const v = n.value;
    if (n.tag === 'FILE' && v !== undefined && /^https?:\/\//u.test(v)) {
      if (!seen.has(v)) {
        seen.add(v);
        out.push(v);
      }
    }
    for (const c of n.children) walk(c);
  }
  for (const r of roots) walk(r);
  return out;
}

// The converter writes it into its FILE, and the media row keeps it as its
// original path. An mhcache.com URL is `/e/1/<token>/<tail>`. The token changes
// with every export, but the tail stays and names the photo. Any other URL, or
// a tail that is not plain path segments, gets a hash of the whole URL as its
// name.
const SAFE_SEGMENT = /^[A-Za-z0-9._-]+$/u;

export function photoNameOf(url: string) {
  const { hostname, pathname } = new URL(url);
  const segments = pathname.split('/').slice(1);
  const tail = segments.slice(3);
  const plain = tail.every(
    (s) => SAFE_SEGMENT.test(s) && s !== '.' && s !== '..'
  );
  if (hostname.endsWith('mhcache.com') && tail.length > 0 && plain) {
    return tail.join('/');
  }
  const hash = createHash('sha256').update(url).digest('hex').slice(0, 16);
  return `${hash}${extname(pathname).toLowerCase()}`;
}

export type Downloader = (url: string, dest: string) => Promise<string>;

// Waits for `task`, but stops after `ms` and throws. This frees a stuck pool
// worker. `AbortController` alone is not sufficient, because a stuck body read
// does not always see the abort. So the function stops the wait on the promise,
// whether the read continues or not.
async function withTimeout<T>(task: Promise<T>, ms: number): Promise<T> {
  // The side that loses the race keeps running. This catch stops a late
  // rejection from becoming an unhandled rejection.
  task.catch(() => undefined);
  const ac = new AbortController();
  const timeout = (async (): Promise<never> => {
    await delay(ms, undefined, { signal: ac.signal });
    throw new Error(`timed out after ${ms}ms`);
  })();
  timeout.catch(() => undefined);
  try {
    return await Promise.race([task, timeout]);
  } finally {
    // Cancels the pending delay when the task wins.
    ac.abort();
  }
}

async function fetchToFile(
  url: string,
  dest: string,
  signal: AbortSignal
): Promise<string> {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, 'Referer': REFERER },
    signal
  });
  if (!res.ok) return `fail(${res.status})`;
  await Bun.write(dest, res);
  return 'ok';
}

async function downloadDefault(url: string, dest: string): Promise<string> {
  let last = 'fail';
  /* eslint-disable no-await-in-loop -- retries are inherently sequential; each attempt must finish before the next */
  for (let attempt = 0; attempt <= RETRIES; attempt += 1) {
    // The abort frees the socket when the read honours it. The withTimeout race
    // makes sure that the worker continues in all cases.
    const controller = new AbortController();
    try {
      const status = await withTimeout(
        fetchToFile(url, dest, controller.signal),
        TIMEOUT_MS
      );
      if (status === 'ok') return 'ok';
      last = status;
    } catch (err) {
      last = `fail(${err instanceof Error ? err.message : String(err)})`;
    } finally {
      controller.abort();
    }
  }
  /* eslint-enable no-await-in-loop */
  return last;
}

function rewriteLocalPaths(
  roots: GedNode[],
  succeeded: Set<string>,
  names: Map<string, string>
): void {
  // Goes through the children as loop variables, not as the recursion
  // parameter. So the value change does not break no-param-reassign. FILE nodes
  // are never roots.
  function visit(children: GedNode[]): void {
    for (const c of children) {
      if (c.tag === 'FILE' && c.value !== undefined && succeeded.has(c.value)) {
        c.value = names.get(c.value)!;
      }
      visit(c.children);
    }
  }
  for (const r of roots) visit(r.children);
}

function noop(): void {
  // The default logger drops the messages.
}

interface MyHeritageOptions {
  // The folder of the gathered photos, each at its name (see photoNameOf). Give
  // it to the ingest as sourceDir, so the changed FILE values resolve.
  stagingDir: string;
  concurrency?: number;
  download?: Downloader;
  log?: (msg: string) => void;
}

interface MyHeritageResult {
  stripped: number;
  dropped: number;
  pruned: number;
  urls: number;
  downloaded: number;
  failed: string[];
}

// True for a raw MyHeritage export. So callers can branch without a flag.
export function isMyHeritageExport(roots: GedNode[]): boolean {
  const head = roots.find((r) => r.tag === 'HEAD');
  if (head === undefined) return false;
  const source = findChild(head, 'SOUR');
  if (source?.value?.toUpperCase().includes('MYHERITAGE') === true) return true;
  return collectFileUrls(roots).some((u) => u.includes('mhcache.com'));
}

// Downloads one photo. The function writes it under `.part` and renames it only
// when it is whole. So a failed or stuck download never leaves a file that
// looks like the photo.
async function fetchInto(download: Downloader, url: string, dest: string) {
  await mkdir(dirname(dest), { recursive: true });
  const part = `${dest}.part`;
  try {
    const status = await download(url, part);
    if (status === 'ok') await rename(part, dest);
    return status;
  } finally {
    await rm(part, { force: true });
  }
}

// The result tells the received URLs and the failed URLs.
async function gatherPhotos(
  names: Map<string, string>,
  options: MyHeritageOptions
) {
  const { stagingDir } = options;
  const download = options.download ?? downloadDefault;
  const log = options.log ?? noop;
  const byName = new Map<string, string[]>();
  for (const [url, name] of names) {
    byName.set(name, [...(byName.get(name) ?? []), url]);
  }
  const succeeded = new Set<string>();
  const missing = [...byName];
  const failed: string[] = [];
  if (byName.size > 0) log(`Downloading ${missing.length} photos…`);
  let done = 0;
  let downloaded = 0;
  await runPool(
    missing,
    options.concurrency ?? DEFAULT_CONCURRENCY,
    async ([name, same]) => {
      done += 1;
      const url = same[0]!;
      const status = await fetchInto(download, url, join(stagingDir, name));
      if (status === 'ok') {
        downloaded += 1;
        for (const u of same) succeeded.add(u);
      } else {
        failed.push(...same);
        log(`  FAIL ${status}  ${url}`);
      }
      log(`Downloaded ${done}/${missing.length} photos`);
    }
  );
  return { succeeded, failed, downloaded };
}

// MyHeritage writes an unknown kind of couple as an EVEN with this TYPE. GEDCOM
// tells the kind with events, such as MARR. So no event already means an
// unknown kind, and the converter drops the EVEN. An EVEN with more data, such
// as a date, stays.
const UNKNOWN_RELATION = 'MYHERITAGE:REL_UNKNOWN';

function isUnknownRelation(n: GedNode) {
  return (
    n.tag === 'EVEN' &&
    (n.value === undefined || n.value === '') &&
    n.children.length === 1 &&
    n.children[0]!.tag === 'TYPE' &&
    n.children[0]!.value === UNKNOWN_RELATION
  );
}

export function dropUnknownRelations(roots: GedNode[]) {
  let dropped = 0;
  for (const root of roots) {
    if (root.tag !== 'FAM') continue;
    const kept = root.children.filter((c) => !isUnknownRelation(c));
    dropped += root.children.length - kept.length;
    root.children = kept;
  }
  return dropped;
}

// The MyHeritage id of a person or family becomes the GEDCOM 7 UID, as written.
export function standardUids(roots: GedNode[]) {
  for (const root of roots) {
    for (const child of root.children) {
      if (child.level === 1 && child.tag === '_UID') child.tag = 'UID';
    }
  }
}

export async function convertMyHeritage(
  roots: GedNode[],
  options: MyHeritageOptions
): Promise<MyHeritageResult> {
  const stripped = stripCutouts(roots);
  const dropped =
    dropTags(roots, DROP_TAGS) +
    dropLooseDates(roots) +
    dropUnknownRelations(roots);
  unparkUnassociatedPhotos(roots);
  standardUids(roots);
  plainEntryPages(roots);
  const pruned = pruneEmptyLeaves(roots);

  const urls = collectFileUrls(roots);
  const names = new Map(urls.map((u) => [u, photoNameOf(u)]));
  const { succeeded, failed, downloaded } = await gatherPhotos(names, options);

  rewriteLocalPaths(roots, succeeded, names);
  transformObjes(roots);

  return {
    stripped,
    dropped,
    pruned,
    urls: urls.length,
    downloaded,
    failed
  };
}
