// The Volume facts in pins.local.json of the data folder. All datasets read and
// save them.
//
// A newer Page pin replaces each pin on the same Image, and each pin with one
// of its pages. Thus a new mark of a page moves the page. A hand pin always
// wins over a pin of the vision model. A pin on an Image keeps the Astia file
// id of the Image, from the list of the Volume at the save. A save ignores the
// clashes with pins on another filming of the Volume (filming.ts). Thus such a
// pin never stops a save on the current filming. files.ts keeps the file on
// disk and handles saves from more than one process.

import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

import {
  pageClash,
  pageNumbering,
  runOf,
  splitSkips
} from '@/common/page-numbering';
import type { SkippedRun } from '@/common/page-numbering';
import type { BookKind, PageMark } from '@/common/types';

import type { Astia } from '../astia/astia';
import { fileStamp, readLocalFile, withLock, writeLocalFile } from './files';
import type { LocalPins } from './files';
import { fileOf, filmingOf, split } from './filming';
import type { Filming } from './filming';
import { isLater, sameFacts } from './stamps';
import { isHand } from './types';
import type { PagePin, Pins } from './types';

// True when `entry` can replace the entries that it clashes with.
function overrides(entry: { by?: string }, clashing: Array<{ by?: string }>) {
  return isHand(entry) || !clashing.some(isHand);
}

function byImage(a: PagePin, b: PagePin) {
  return a.image - b.image;
}

type Clash = (pin: PagePin) => (p: PagePin) => boolean;

// A clash rule for a page set by hand. Only a pin on the same Image clashes,
// because a book can have a page two times, filmed two times or numbered two
// times.
function sameImage(pin: PagePin) {
  return (p: PagePin) => p.image === pin.image;
}

// The list with the Page pin, unless a clashing pin wins. The stale pins of the
// Volume of `filming` do not count.
function withPagePin(
  pins: PagePin[],
  pin: PagePin,
  filming: Filming,
  clash: Clash
) {
  const clashes = clash(pin);
  const weighed = split(filming, pins).current;
  if (!overrides(pin, weighed.filter(clashes))) return pins;
  return [...pins.filter((p) => !clashes(p)), pin].sort(byImage);
}

// The Volumes in the local file, without the Record pins that are left there.
// No dataset cites those Record pins.
function readVolumes(local: LocalPins) {
  return Object.fromEntries(
    Object.entries(local.volumes).map(([id, volume]) => {
      const { records: _left, ...rest } = volume;
      return [id, rest];
    })
  );
}

// The local file as one save reads it under the lock, and the current Astia
// filming of the Volume of the save.
interface Draft {
  local: LocalPins;
  filming: Filming;
}

function mergedVolumes(draft: Draft) {
  return readVolumes(draft.local);
}

function addPagePin(
  draft: Draft,
  title: string,
  pin: PagePin,
  clash: Clash = pageClash
) {
  const { filming } = draft;
  const { volumeId } = filming;
  const known = mergedVolumes(draft)[volumeId]?.pages ?? [];
  const weighed = split(filming, known).current;
  if (!overrides(pin, weighed.filter(clash(pin)))) return;
  const ends = splitEnds(weighed, pin);
  if (ends === null) return;
  const { volumes } = draft.local;
  const volume = volumes[volumeId];
  const pages = ends.reduce(
    (kept, image) =>
      withPagePin(kept, endOf(filming, pin, image), filming, sameImage),
    withPagePin(volume?.pages ?? [], pin, filming, clash)
  );
  volumes[volumeId] = {
    ...volume,
    title: volume?.title ?? title,
    pages
  };
}

// A skip on the Image, where the page of `pin` splits a skipped run.
function endOf(filming: Filming, pin: PagePin, image: number): PagePin {
  return {
    image,
    pages: [],
    note: pin.note ?? 'set in the Scan viewer',
    by: pin.by ?? 'hand',
    ...fileOf(filming, image)
  };
}

// A page in a run of skipped Images splits the run. The rest on each side stays
// skipped. The result gives the skips on each side. It is null when the page is
// not saved, because a hand skip there wins over a page of the vision model.
function splitEnds(weighed: PagePin[], pin: PagePin) {
  const run = pin.pages.length === 0 ? null : runOf(weighed, pin.image);
  if (run === null) return [];
  if (!isHand(pin) && skippedByHand(weighed, run)) return null;
  return splitSkips(weighed, pin.image);
}

// True when a person set the skips of the run by hand.
function skippedByHand(pins: PagePin[], run: SkippedRun) {
  return pins.some(
    (p) =>
      p.pages.length === 0 &&
      p.image >= run.from &&
      p.image <= run.to &&
      isHand(p)
  );
}

// A cited page, in a book of this kind.
interface Cited {
  page: number;
  kind: BookKind | null;
}

// A Volume with numbered pages has two numbers on each Image. The new Page pin
// follows the pins in that Volume, or else the count.
function pagesFor(draft: Draft, { page, kind }: Cited) {
  const { filming } = draft;
  const known = mergedVolumes(draft)[filming.volumeId]?.pages ?? [];
  const { current } = split(filming, known);
  return pageNumbering(current, filming.files.length, kind).pinPages(page);
}

// The pages that a Page pin for the cited page gives on `image`.
function pagePin(
  draft: Draft,
  cited: Cited,
  image: number,
  by: 'hand' | 'vision'
): PagePin {
  return {
    image,
    pages: pagesFor(draft, cited),
    note: by === 'hand' ? 'marked in the app' : 'read by the vision model',
    by,
    ...fileOf(draft.filming, image)
  };
}

// Opens the Page pins and Record ranges of a data folder. Its datasets share
// them. The saves use file ids from the lists of `astia`. `saved` gets each
// write with the saved Volumes.
export function openStore(
  folder: string,
  options: { astia: Astia; saved?: (local: LocalPins) => void }
) {
  const { astia } = options;
  const localFile = join(folder, 'pins.local.json');
  const lockFile = join(folder, 'pins.lock');
  let merged: { stamp: string; volumes: Promise<Pins['volumes']> } | null =
    null;

  async function readLocal() {
    return await readLocalFile(localFile);
  }

  async function stamp() {
    return await fileStamp(localFile);
  }

  // Writes the file. Each changed Volume gets a stamp with the time, unless it
  // has its own stamp.
  async function write(local: LocalPins) {
    const before = (await readLocalFile(localFile)).volumes;
    const now = new Date().toISOString();
    for (const [id, volume] of Object.entries(local.volumes)) {
      const was = before[id];
      if (volume.saved === was?.saved && !sameFacts(volume, was)) {
        volume.saved = now;
      }
    }
    await writeLocalFile(localFile, local);
    options.saved?.(local);
  }

  // One write of the local file with the changes of `edit`.
  async function saving(edit: (local: LocalPins) => void) {
    await mkdir(folder, { recursive: true });
    await withLock(lockFile, async () => {
      const local = await readLocal();
      edit(local);
      await write(local);
    });
    merged = null;
  }

  return {
    astia,

    // The Volumes of the local file. The store keeps them while the file does
    // not change.
    async volumes() {
      const now = await stamp();
      if (merged?.stamp !== now) {
        merged = {
          stamp: now,
          volumes: readLocal().then(readVolumes)
        };
      }
      return await merged.volumes;
    },

    // The stamp changes when the local file changes, from this process or
    // another.
    stamp,

    // The filming of the Volume for a save on an Image.
    filmingOf: async (volumeId: string) => await filmingOf(astia, volumeId),

    // Saves a Page pin for the cited page of a reference on the Image, by hand
    // or by the model, unless a hand pin there wins. This is one write.
    async savePagePin(
      filming: Filming,
      cited: Cited,
      at: { volume: string; image: number; by: 'hand' | 'vision' }
    ) {
      await saving((local) => {
        const draft = { local, filming };
        addPagePin(draft, at.volume, pagePin(draft, cited, at.image, at.by));
      });
    },

    // Saves Page pins for the page numbers that the vision model read on the
    // Images of the Volume. A hand pin on an Image wins. `replace` first
    // removes all Page pins of the Volume, also the hand pins (Heikki,
    // 2026-11-16: the Scan viewer gives a warning about them). This is one
    // write.
    async savePageReadings(
      filming: Filming,
      volume: string,
      readings: Array<{ image: number; pages: number[] }>,
      { replace = false } = {}
    ) {
      await mkdir(folder, { recursive: true });
      await withLock(lockFile, async () => {
        const draft = { local: await readLocal(), filming };
        const kept = draft.local.volumes[filming.volumeId];
        if (replace && kept !== undefined) {
          const { current } = split(filming, kept.pages);
          kept.pages = kept.pages.filter((p) => !current.includes(p));
        }
        for (const { image, pages } of readings) {
          addPagePin(draft, volume, {
            image,
            pages,
            note: 'read by the vision model',
            by: 'vision',
            ...fileOf(filming, image)
          });
        }
        await write(draft.local);
      });
      merged = null;
    },

    // Saves a hand Page pin of `pages` on the Image, as the Scan viewer sets
    // it. `pages` has two pages of a spread, or one, as typed. No pages skip
    // the Image. With a skip before or after it and no pin between, it also
    // skips the Images between. Null removes the Page pins there, by hand or by
    // the vision model, so the count includes the Image again. This is one
    // write.
    async setImagePage(
      filming: Filming,
      volume: string,
      image: number,
      pages: number[] | null
    ) {
      await mkdir(folder, { recursive: true });
      await withLock(lockFile, async () => {
        const draft = { local: await readLocal(), filming };
        const kept = draft.local.volumes[filming.volumeId];
        const current = split(filming, kept?.pages ?? []).current;
        if (pages === null) {
          if (kept === undefined) return;
          kept.pages = kept.pages.filter(
            (p) => !(p.image === image && current.includes(p))
          );
        } else {
          addPagePin(
            draft,
            volume,
            {
              image,
              pages,
              note: 'set in the Scan viewer',
              by: 'hand',
              ...fileOf(filming, image)
            },
            sameImage
          );
        }
        await write(draft.local);
      });
      merged = null;
    },

    // Removes every Page pin of the filming of the Volume, by hand or by the
    // vision model. Then the count uses the usual numbering of the Book.
    async clearPages(filming: Filming) {
      await saving((local) => {
        const kept = local.volumes[filming.volumeId];
        if (kept === undefined) return;
        const { current } = split(filming, kept.pages);
        kept.pages = kept.pages.filter((p) => !current.includes(p));
      });
    },

    // Marks the page numbers of the Volume as checked or none. Null removes the
    // mark. A Volume has one mark at a time. This is one write.
    async markPages(volumeId: string, as: PageMark | null) {
      await saving((local) => {
        const { volumes } = local;
        const { mark: _, ...kept } = volumes[volumeId] ?? { pages: [] };
        volumes[volumeId] = as === null ? kept : { ...kept, mark: as };
      });
    },

    // The pins in the local file.
    async kept() {
      return await readLocal();
    },

    // Takes Volumes from another place, for example the Offload folder. Each
    // Volume replaces the local copy as a whole when it is later, or when the
    // file has no copy.
    async adopt(volumes: Pins['volumes']) {
      const have = (await readLocal()).volumes;
      if (!Object.entries(volumes).some(([id, v]) => isLater(v, have[id]))) {
        return;
      }
      await saving((local) => {
        const { volumes: kept } = local;
        for (const [id, v] of Object.entries(volumes)) {
          if (isLater(v, kept[id])) kept[id] = v;
        }
      });
    }
  };
}

export type Store = ReturnType<typeof openStore>;
