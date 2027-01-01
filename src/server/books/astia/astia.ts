import { createHash } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';

import { bookKind, decodeEntities, yearRange } from '@/server/common/text';
import type { BookKind, Years } from '@/server/common/text';
import { sshyImageOf, viewerUrl } from '@/shared/image-address';
import { trusted } from '@/shared/trusted';
import type { AtSshy } from '@/shared/types';

const ASTIA = 'https://astia.narc.fi/uusiastia';
const USER_AGENT = 'sukulinja-citation-mapper/0.1';
const REQUEST_GAP_MS = 1000;
const BACKOFF_MS = 30_000;

// The retry rules of a request. `attempts` is the number of tries. `waitMs` is
// the first wait after a server error, and it doubles after each error.
// `maxWaitMs` is the longest useful wait. A 429 backoff or a Retry-After that
// is longer ends the request.
interface Patience {
  attempts: number;
  waitMs: number;
  maxWaitMs: number;
}

// The crawl runs with no person present, so it waits through an outage.
const CRAWL: Patience = { attempts: 6, waitMs: 5000, maxWaitMs: Infinity };
// A person waits in the Scan viewer. Thus the request tries again after a short
// error, but stops during an outage.
const VIEWER: Patience = { attempts: 3, waitMs: 500, maxWaitMs: 2000 };

// The series in the population-register archive that cannot hold the books that
// the app needs. The crawl skips them, so it stays small.
const SKIP_SERIES =
  /muutt|kuoll|haudat|vieras|rikos|asevelv|perukir|rippilast|kinkeri|eronn|ilmoitu|kirjeist|kortist|toisteet/i;

interface Unit {
  id: string;
  level: string;
  label: string;
  digitized: boolean;
}

export interface Volume extends Unit {
  kind: BookKind | null;
  // A span with gaps lists the ranges.
  years: Years | null;
  parts: Years[];
  // It is set when the Images of the Volume come from SSHY, because Astia had
  // none. Then `digitized` is true.
  sshy: AtSshy | null;
}

export interface ImageRef {
  volumeId: string;
  image: number;
}

export type ImageSize = 'full' | 'thumb';

export interface Astia {
  // The Volumes of the population register of the archive (I
  // VÄESTÖREKISTERIARKISTO).
  archiveVolumes: (archiveId: string) => Promise<Volume[]>;
  // The same Volumes as Astia lists them at this moment. The function asks for
  // each series of the archive, so it takes many seconds. It keeps nothing.
  archiveVolumesNow: (archiveId: string) => Promise<Volume[]>;
  // The file ids of the Images of the Volume, in viewer order. They are full
  // size, or the 250px thumbnails that Astia lists beside them.
  volumeImages: (volumeId: string, size?: ImageSize) => Promise<string[]>;
  // The result is null when the cache has no list of the Volume.
  cachedImages: (volumeId: string) => Promise<string[] | null>;
  // The cache keeps its old list. After a new scan, every id is different. The
  // function asks one time in each run, and again after a new list is kept.
  // Until then, it keeps a found new scan beside the cache. That scan replaces
  // the Astia list while Astia is not available, for example after a restart.
  peekImages: (volumeId: string) => Promise<string[]>;
  // The list of Astia at this moment. The function asks each time and keeps
  // nothing.
  imagesNow: (volumeId: string) => Promise<string[]>;
  // True when a peek in this run, or a kept new scan, found the list of the
  // Volume without the file, full size or thumbnail. Then the file is gone with
  // a new scan. The function does not ask Astia.
  isGone: (volumeId: string, fileId: string) => Promise<boolean>;
  refreshImages: (volumeId: string) => Promise<void>;
  // When it changes, the results from the old lists are out of date.
  refreshed: () => number;
  // The title of the archive from Astia ("Pieksämäen seurakunnan arkisto"), or
  // null when Astia does not give it.
  archiveTitle: (archiveId: string) => Promise<string | null>;
  // Every top-level archive with a title that starts with `letter` (lower
  // case), as the Astia page "Selaa aineistoja" lists them.
  archivesByLetter: (letter: string) => Promise<ListedArchive[]>;
  // The function throws NoImageError when Astia has no file with that id.
  imageBytes: (volumeId: string, fileId: string) => Promise<Uint8Array>;
}

// The title is followed by the creator of the archive: "Puumalan seurakunnan
// arkisto ( Puumalan seurakunta )".
interface ListedArchive {
  id: string;
  title: string;
}

// A failed request to Astia. Astia was not available, refused, or gave nothing.
// Such an error goes away, so callers report it and try again later. Any other
// error is a bug.
export class AstiaError extends Error {
  override name = 'AstiaError';
  // The words for the person.
  readonly shown: string = "Astia couldn't be reached or gave no answer.";
}

// Astia had no file with the requested id. The cause is a short error that
// continued after all tries, or an id that a new scan of its Volume removed.
export class NoImageError extends AstiaError {
  override name = 'NoImageError';
}

// The address of an Image in a Link, and the mark of an Image at SSHY.
export function addressOf(volumeId: string, fileId: string) {
  const url = viewerUrl(volumeId, fileId);
  return sshyImageOf(fileId) === null ? { url } : { url, sshy: true as const };
}

export async function viewerUrls(astia: Astia, volumeId: string) {
  return (await astia.volumeImages(volumeId)).map((f) =>
    viewerUrl(volumeId, f)
  );
}

// ---------------------------------------------------------------- labels

const RANGE = /(?<from>1[5-9]\d\d)\s*-\s*(?<to>1[5-9]\d\d)/g;

function toYears(groups: Record<string, string> | undefined) {
  return { from: Number(groups!.from), to: Number(groups!.to) };
}

// Reads the years from a label: "I Aa:3 Pää- ja rippikirjat, 1766-1771,
// 1788-1789 kylät Hankamäki-Orala (1766-1789)". The range in brackets at the
// end is the span of the whole Volume. The ranges before it are its parts.
export function volumeYears(label: string) {
  const span = /\((?<from>1[5-9]\d\d)\s*-\s*(?<to>1[5-9]\d\d)\)\s*$/.exec(
    label
  );
  if (span === null) {
    const years = yearRange(label);
    return { years, parts: years === null ? [] : [years] };
  }
  const listed = [...label.slice(0, span.index).matchAll(RANGE)].map((m) =>
    toYears(m.groups)
  );
  const years = toYears(span.groups);
  return { years, parts: listed.length > 0 ? listed : [years] };
}

export function volumeOf(unit: Unit): Volume {
  return {
    ...unit,
    kind: bookKind(unit.label),
    ...volumeYears(unit.label),
    sshy: null
  };
}

// ---------------------------------------------------------------- over HTTP

const IMAGE_LIST = 'ws/aineisto/digitoidut.php';

function imagesPath(volumeId: string) {
  return `${IMAGE_LIST}?id=${volumeId}`;
}

interface ImageLists {
  isot?: XmlNode[];
  pienet?: XmlNode[];
}

// The answer about an archive, a series or a Volume.
interface UnitAnswer {
  sisaltyvat?: XmlNode[] | '';
  titles?: string;
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

interface AstiaOptions {
  fetch?: Fetch;
  sleep?: (ms: number) => Promise<void>;
}

// Astia returns XML converted to JSON: elements as {name, children, tagData}.
interface XmlNode {
  name: string;
  tagData?: string;
  children?: XmlNode[];
}

function childValue(node: XmlNode, name: string) {
  return node.children?.find((c) => c.name === name)?.tagData ?? '';
}

function isBlank(bytes: Uint8Array) {
  return bytes.every((b) => b === 0x20 || (b >= 0x09 && b <= 0x0d));
}

// The list of a Volume that Astia has not digitized. Astia answers with a 500
// and "Virheellinen haku. Ei tiedostoja." in place of an empty list.
const NO_FILES = '{"isot":[],"pienet":[]}';

async function saysNoFiles(res: Response) {
  return (
    res.status === 500 &&
    (await res.text().catch(() => '')).includes('Ei tiedostoja')
  );
}

function hasContent(bytes: Uint8Array) {
  return !isBlank(bytes);
}

// All Astia Images are JPEGs. Instead of an Image, Astia can answer with its
// "no preview" placeholder, a PNG. This occurs sometimes as a short error, like
// an empty answer, and a cache must not keep it. It also occurs always for an
// id that Astia no longer has, for example after a new scan.
function isJpeg(bytes: Uint8Array) {
  return bytes[0] === 0xff && bytes[1] === 0xd8;
}

function retryWait(
  res: Response,
  empty: boolean,
  patience: Patience,
  attempt: number
) {
  const retryable = res.status === 429 || res.status >= 500 || empty;
  if (!retryable || attempt >= patience.attempts) return null;
  const retryAfter = Number(res.headers.get('Retry-After'));
  const base = res.status === 429 ? BACKOFF_MS : patience.waitMs;
  const wait = retryAfter > 0 ? retryAfter * 1000 : base * 2 ** (attempt - 1);
  return wait <= patience.maxWaitMs ? wait : null;
}

// Astia answers with JSON. During maintenance, it answers every path with its
// notice page, as a 200. Thus an answer that is not JSON is an Astia failure,
// not a bug.
function parseAnswer(body: string, path: string) {
  try {
    return JSON.parse(body) as unknown;
  } catch (err) {
    throw new AstiaError(`not JSON on ${path}`, { cause: err });
  }
}

function fileIds(json: ImageLists, size: ImageSize) {
  const files = size === 'full' ? json.isot : json.pienet;
  return (files ?? []).map((f) => childValue(f, 'URL'));
}

export function sameIds(a: string[], b: string[]) {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

function unitsOf(json: { sisaltyvat?: XmlNode[] | '' }) {
  const children = json.sisaltyvat === '' ? [] : (json.sisaltyvat ?? []);
  return children.map((c): Unit => ({
    id: childValue(c, 'ID'),
    level: childValue(c, 'TASO'),
    label: decodeEntities(childValue(c, 'LABEL')),
    digitized: childValue(c, 'DIGI') === 'true'
  }));
}

// Astia over HTTP. The client keeps its answers about archives and Volumes in
// `cacheDir` permanently. It sends those requests one at a time with a gap, so
// callers can use Promise.all. The client does not keep Images (Storage keeps
// them) and does not queue them. The ZIP download of Astia fetches Images with
// no gap, so the callers queue them as necessary.
export function openAstia(cacheDir: string, options: AstiaOptions = {}): Astia {
  const send = options.fetch ?? fetch;
  const sleep = options.sleep ?? Bun.sleep;
  let gate: Promise<unknown> = Promise.resolve();
  const inflight = new Map<string, Promise<unknown>>();
  const fetchingPast = new Map<string, Promise<string>>();
  let refreshes = 0;
  const peeked = new Map<string, Promise<ImageLists>>();
  const volumesByArchive = new Map<string, Promise<Volume[]>>();
  // The lists of Volumes that cachedImages read from the cache, until a new
  // list is kept.
  const readLists = new Map<string, ImageLists>();

  async function throttled<T>(fn: () => Promise<T>) {
    const run = gate.then(fn);
    gate = run
      .catch(() => undefined)
      .then(async () => {
        await sleep(REQUEST_GAP_MS);
      });
    return await run;
  }

  // A request that cannot reach Astia also gives an AstiaError.
  async function reach(path: string) {
    try {
      return await send(`${ASTIA}/${path}`, {
        headers: { 'User-Agent': USER_AGENT }
      });
    } catch (err) {
      throw new AstiaError(`${String(err)} on ${path}`, { cause: err });
    }
  }

  // Astia sometimes answers with a short 500 error, or with a 200 that is not
  // the answer (empty, or not `usable`). The function tries those again, and
  // also 429s. When such an answer continues, it means "nothing here", and the
  // result is null.
  async function request(
    path: string,
    patience: Patience,
    attempt: number,
    usable = hasContent
  ): Promise<Uint8Array | null> {
    const res = await reach(path);
    if (path.startsWith(IMAGE_LIST) && (await saysNoFiles(res)))
      return new TextEncoder().encode(NO_FILES);
    const body = res.ok ? await res.bytes() : new Uint8Array();
    const empty = res.ok && !usable(body);
    const wait = retryWait(res, empty, patience, attempt);
    if (wait !== null) {
      const why = empty ? 'unusable response' : String(res.status);
      console.log(`  ${why} on ${path}, waiting ${Math.round(wait / 1000)}s`);
      await sleep(wait);
      return await request(path, patience, attempt + 1, usable);
    }
    if (empty) return null;
    if (!res.ok) throw new AstiaError(`${res.status} ${path}`);
    return body;
  }

  function cacheKey(path: string) {
    return createHash('sha1').update(path).digest('hex');
  }

  function cacheFile(key: string) {
    return Bun.file(join(cacheDir, `${key}.json`));
  }

  // An answer that stays empty means "nothing here".
  async function crawled(path: string) {
    const bytes = await throttled(async () => await request(path, CRAWL, 1));
    return bytes === null ? '{}' : new TextDecoder().decode(bytes);
  }

  async function cachedFetch(key: string, path: string) {
    const cached = cacheFile(key);
    if (await cached.exists()) return (await cached.json()) as unknown;
    const body = await crawled(path);
    // The function reads the answer before it keeps it, so it never keeps a
    // notice page.
    const json = parseAnswer(body, path);
    // Astia can digitize the Volume later, so the next run asks again.
    if (body !== NO_FILES) await Bun.write(cached, body);
    return json;
  }

  async function fetchJson(path: string) {
    const key = cacheKey(path);
    let hit = inflight.get(key);
    if (hit === undefined) {
      hit = cachedFetch(key, path);
      inflight.set(key, hit);
      // The client does not keep a failure. The app continues, and Astia comes
      // back.
      hit.catch(() => inflight.delete(key));
    }
    return await hit;
  }

  // Callers that ask in the meantime share the request.
  async function fetchPast(path: string) {
    let hit = fetchingPast.get(path);
    if (hit === undefined) {
      hit = (async () => {
        const bytes = await throttled(
          async () => await request(path, VIEWER, 1)
        );
        if (bytes === null) throw new AstiaError(`no answer ${path}`);
        return new TextDecoder().decode(bytes);
      })();
      fetchingPast.set(path, hit);
      void hit
        .catch(() => undefined)
        .finally(() => {
          fetchingPast.delete(path);
        });
    }
    return await hit;
  }

  // When the fetch fails, the cache keeps its old value.
  async function refetchJson(path: string) {
    const key = cacheKey(path);
    const body = await fetchPast(path);
    if (body === NO_FILES) throw new AstiaError(`no files on ${path}`);
    const json = parseAnswer(body, path);
    await Bun.write(cacheFile(key), body);
    readLists.delete(key);
    inflight.set(key, Promise.resolve(json));
    refreshes += 1;
  }

  // The path of a new scan that a peek found. The client keeps it beside the
  // cached list of the Volume until a new list is kept.
  function rescanPath(volumeId: string) {
    const key = cacheKey(imagesPath(volumeId));
    return join(cacheDir, `${key}.rescan.json`);
  }

  // The client reads each kept scan one time, until a peek or a refresh changes
  // it.
  const keptRescans = new Map<string, Promise<ImageLists | null>>();
  async function keptRescan(volumeId: string) {
    let hit = keptRescans.get(volumeId);
    if (hit === undefined) {
      hit = Bun.file(rescanPath(volumeId))
        .json()
        .then((json: unknown) => trusted<ImageLists>(json))
        .catch(() => null);
      keptRescans.set(volumeId, hit);
    }
    return await hit;
  }

  async function forgetRescan(volumeId: string) {
    keptRescans.delete(volumeId);
    await rm(rescanPath(volumeId), { force: true });
  }

  // The Astia list now. The client keeps it when it is different from the
  // cached list, so the new scan stays after the run.
  async function peekPast(volumeId: string) {
    const path = imagesPath(volumeId);
    const body = await fetchPast(path);
    const json = trusted<ImageLists>(parseAnswer(body, path));
    const cached = trusted<ImageLists | null>(
      await cacheFile(cacheKey(path))
        .json()
        .catch(() => null)
    );
    // A Volume with Images does not lose them all in a new scan.
    const before = cached === null ? [] : fileIds(cached, 'full');
    if (before.length > 0 && body === NO_FILES) {
      throw new AstiaError(`no files now on ${path}`);
    }
    const now = fileIds(json, 'full');
    if (cached === null || sameIds(before, now)) {
      await forgetRescan(volumeId);
    } else {
      keptRescans.set(volumeId, Promise.resolve(json));
      await Bun.write(rescanPath(volumeId), JSON.stringify(json));
    }
    return json;
  }

  function unitPath(id: string) {
    return `ws/aineisto/readOne.php?id=${id}`;
  }

  async function readOne(id: string) {
    return trusted<UnitAnswer>(await fetchJson(unitPath(id)));
  }

  async function readOneNow(id: string) {
    const path = unitPath(id);
    return trusted<UnitAnswer>(parseAnswer(await crawled(path), path));
  }

  async function crawlSeries(id: string, read = readOne): Promise<Volume[]> {
    const units = unitsOf(await read(id));
    const volumes = units.filter((u) => u.level === 'file').map(volumeOf);
    const series = units.filter(
      (u) => u.level !== 'file' && !SKIP_SERIES.test(u.label)
    );
    const nested = await Promise.all(
      series.map(async (u) => await crawlSeries(u.id, read))
    );
    return [...volumes, ...nested.flat()];
  }

  async function crawlArchive(archiveId: string, read = readOne) {
    const units = unitsOf(await read(archiveId));
    const register = units.find((u) => /VÄESTÖREKISTERI/i.test(u.label));
    return register === undefined ? [] : await crawlSeries(register.id, read);
  }

  return {
    async archiveVolumes(archiveId) {
      let hit = volumesByArchive.get(archiveId);
      if (hit === undefined) {
        hit = crawlArchive(archiveId);
        volumesByArchive.set(archiveId, hit);
        hit.catch(() => volumesByArchive.delete(archiveId));
      }
      return await hit;
    },

    archiveVolumesNow: async (archiveId) =>
      await crawlArchive(archiveId, readOneNow),

    async volumeImages(volumeId, size = 'full') {
      const json = trusted<ImageLists>(await fetchJson(imagesPath(volumeId)));
      return fileIds(json, size);
    },

    async cachedImages(volumeId) {
      const key = cacheKey(imagesPath(volumeId));
      let json = readLists.get(key);
      if (json === undefined) {
        const cached = cacheFile(key);
        if (!(await cached.exists())) return null;
        json = trusted<ImageLists>(await cached.json());
        readLists.set(key, json);
      }
      return fileIds(json, 'full');
    },

    async peekImages(volumeId) {
      let hit = peeked.get(volumeId);
      if (hit === undefined) {
        hit = peekPast(volumeId);
        peeked.set(volumeId, hit);
        // The client does not keep a failure, because Astia comes back.
        hit.catch(() => peeked.delete(volumeId));
      }
      try {
        return fileIds(await hit, 'full');
      } catch (err) {
        const kept = await keptRescan(volumeId);
        if (kept === null) throw err;
        return fileIds(kept, 'full');
      }
    },

    async imagesNow(volumeId) {
      const path = imagesPath(volumeId);
      const body = await fetchPast(path);
      return fileIds(trusted<ImageLists>(parseAnswer(body, path)), 'full');
    },

    async isGone(volumeId, fileId) {
      const peek = await peeked.get(volumeId)?.catch(() => null);
      const lists = peek ?? (await keptRescan(volumeId));
      if (lists === null) return false;
      const sizes: ImageSize[] = ['full', 'thumb'];
      return !sizes.some((size) => fileIds(lists, size).includes(fileId));
    },

    async refreshImages(volumeId) {
      await refetchJson(imagesPath(volumeId));
      peeked.delete(volumeId);
      // If the removal fails, the old file is only a list that matches the new
      // list.
      await forgetRescan(volumeId).catch(() => undefined);
    },

    refreshed: () => refreshes,

    async archiveTitle(archiveId) {
      try {
        const title = (await readOne(archiveId)).titles ?? '';
        return title === '' ? null : decodeEntities(title);
      } catch {
        return null;
      }
    },

    async archivesByLetter(letter) {
      const path = `ws/getArkistoList.php?letter=${encodeURIComponent(letter)}`;
      const listed = await fetchJson(path);
      if (!Array.isArray(listed)) return [];
      return trusted<Array<{ id?: unknown; nimekkeet?: unknown }>>(
        listed
      ).flatMap(({ id, nimekkeet }) =>
        typeof id === 'string' && typeof nimekkeet === 'string'
          ? [{ id, title: decodeEntities(nimekkeet) }]
          : []
      );
    },

    async imageBytes(volumeId, fileId) {
      const path = `ws/getFile.php?fileId=${fileId}&aineistoId=${volumeId}`;
      const body = await request(path, VIEWER, 1, isJpeg);
      if (body === null) throw new NoImageError(`no image ${path}`);
      return body;
    }
  };
}
