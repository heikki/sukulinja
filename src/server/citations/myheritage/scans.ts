// Astia Links for MyHeritage's Church-book references, resolved on demand,
// and every save of where one is: a Conversion, a Match or a Discard. Opened by
// data folder, whose Page pins and Record ranges every dataset shares, then
// by dataset, whose Conversions and Matches are in its citations.

import type { Database } from 'bun:sqlite';

import type {
  Link,
  LinkResolution,
  VolumeChoice,
  VolumeChoices
} from '@/common/types';

import { archiveAmong } from '../astia/archives';
import { AstiaError } from '../astia/astia';
import type { Astia, Volume } from '../astia/astia';
import type { Viewport } from '../astia/jpeg';
import type { Parishes } from '../astia/parishes';
import { OLD_FILMING, onOldFilming } from '../images';
import type { Images } from '../images';
import type { Pins, VolumeFacts } from '../volume-facts';
import { resolveChurchBookRef } from './pins/locate';
import { openPins } from './pins/pins';
import type { BoxAt, ConversionTarget, PinStore } from './pins/pins';
import { openRecordLinks } from './pins/record-links';
import type { ChurchBookRef } from './record';
import { referencesOf } from './references';
import type { Candidate, Match } from './vision/matcher';
import type { Fractions } from './vision/reader';

// The pins resolution reads, but no Reference pins: a reference's links by
// the Book it cites, not by where it was pinned before.
async function byBook(pins: PinStore) {
  return { volumes: (await pins.snapshot()).volumes, references: {} };
}

// A reading's Box in pixels of the full-size Image.
function inPixels(box: Fractions, size: Viewport) {
  const left = Math.round(box.left * size.width);
  const top = Math.round(box.top * size.height);
  const right = Math.round((box.left + box.width) * size.width);
  const bottom = Math.round((box.top + box.height) * size.height);
  return {
    left,
    top,
    width: Math.max(1, Math.min(size.width, right) - left),
    height: Math.max(1, Math.min(size.height, bottom) - top)
  };
}

function choiceOf(v: Volume): VolumeChoice {
  return { id: v.id, label: v.label, years: v.years };
}

// By first year; a Volume whose years can't be read goes last.
function byYears(a: Volume, b: Volume) {
  return (a.years?.from ?? Infinity) - (b.years?.from ?? Infinity);
}

// A dataset's references resolved with the pins saved so far, against the
// Astia given, each in its parish's archive. `images` says where a Match
// can be saved, as where an entry can be cited.
function openScans({
  pins,
  astia,
  parishes,
  images
}: {
  pins: PinStore;
  astia: Astia;
  parishes: Parishes;
  images: Images;
}) {
  // Where the reference links in its parish's archive, with `snapshot`.
  async function resolveIn(ref: ChurchBookRef, snapshot: Pins) {
    const archiveId = parishes.archiveOf(ref.parish);
    return await resolveChurchBookRef(astia, ref, snapshot, archiveId);
  }

  // The Volumes of every series of the reference's parish, for checking a
  // Conversion and choosing another Volume.
  async function parishVolumes(ref: ChurchBookRef) {
    const archiveId = parishes.archiveOf(ref.parish);
    return archiveId === null ? [] : await astia.archiveVolumes(archiveId);
  }

  // Where the reference links, with the pins saved so far. A request to
  // Astia failing is a reason it has none for now; anything else thrown is
  // a bug, and is thrown on.
  async function resolveRef(ref: ChurchBookRef): Promise<LinkResolution> {
    try {
      return await resolveIn(ref, await pins.snapshot());
    } catch (err) {
      if (err instanceof AstiaError) return { unlinked: 'astia-error' };
      throw err;
    }
  }

  async function linkedVolumes(ref: ChurchBookRef) {
    const matched = await resolveIn(ref, await byBook(pins));
    const links = 'links' in matched ? matched.links : [];
    return new Set(links.map((l) => l.volumeId));
  }

  return {
    resolveRef,

    // What resolution reads: the folder's facts about Volumes with the
    // dataset's Conversions and Matches read over them.
    snapshot: async () => await pins.snapshot(),

    // The dataset's Conversions and Matches as the pins they're kept as.
    linkedPins: () => pins.linkedPins(),

    // Changes when a save, a Volume's list kept anew, or a spelling given
    // another archive changes what references resolve to.
    stamp: async () =>
      `${await pins.stamp()}/${astia.refreshed()}/${parishes.stamp()}`,

    // The Volumes each reference links, in the parish archive; none for a
    // reference in another parish, which is never resolved: it would crawl
    // that parish's Volumes from Astia.
    async archiveLinks(archiveId: string, refs: ChurchBookRef[]) {
      const snapshot = await pins.snapshot();
      return await Promise.all(
        refs.map(async (ref): Promise<string[]> => {
          if (parishes.archiveOf(ref.parish) !== archiveId) return [];
          const resolved = await resolveIn(ref, snapshot);
          return 'unlinked' in resolved
            ? []
            : resolved.links.map((l) => l.volumeId);
        })
      );
    },

    // Each reference's Link in the Volume, or null for one resolving
    // elsewhere; null for them all when the Volume is in none of their
    // parishes. Only the Volume's parish's references are resolved:
    // another parish's would crawl its Volumes from Astia.
    async volumeLinks(volumeId: string, refs: ChurchBookRef[]) {
      const archive = await archiveAmong(
        astia,
        volumeId,
        parishes.ranked(refs.map((r) => r.parish))
      );
      if (archive === null) return null;
      const snapshot = await pins.snapshot();
      return await Promise.all(
        refs.map(async (ref): Promise<Link | null> => {
          if (parishes.archiveOf(ref.parish) !== archive) return null;
          const resolved = await resolveIn(ref, snapshot);
          if ('unlinked' in resolved) return null;
          return resolved.links.find((l) => l.volumeId === volumeId) ?? null;
        })
      );
    },

    // The Volumes the existing resolution links a reference to, by the
    // Book it cites, with each one's Image count, years and the Image it
    // links if any: where Vision Match searches.
    async matchCandidates(ref: ChurchBookRef) {
      const resolved = await resolveIn(ref, await byBook(pins));
      if ('unlinked' in resolved) return [];
      const volumes = await parishVolumes(ref);
      return await Promise.all(
        resolved.links.map(async (l): Promise<Candidate> => ({
          volumeId: l.volumeId,
          volume: l.volume,
          images: (await astia.volumeImages(l.volumeId)).length,
          years: volumes.find((v) => v.id === l.volumeId)?.years ?? null,
          start: l.precision === 'volume' ? null : l.image
        }))
      );
    },

    // The digitized Volumes of the parish a reference can be put in: of
    // the Book it cites, those it links by that Book first.
    async volumeChoices(ref: ChurchBookRef): Promise<VolumeChoices> {
      const volumes = (await parishVolumes(ref)).filter(
        (v) => v.digitized && ref.kind !== null && v.kind === ref.kind
      );
      const linked = [...(await linkedVolumes(ref))];
      const fits = linked.flatMap((id) => {
        const v = volumes.find((u) => u.id === id);
        return v === undefined ? [] : [v];
      });
      const others = volumes
        .filter((v) => !linked.includes(v.id))
        .toSorted(byYears);
      return { fits: fits.map(choiceOf), others: others.map(choiceOf) };
    },

    // Saves a Conversion at a target the Citations checked citable, `volume`
    // being its Volume's label, and gives the reference's links as they
    // now resolve, with what it did.
    async convertRef(
      ref: ChurchBookRef,
      target: ConversionTarget,
      volume: string
    ) {
      const linked = (await linkedVolumes(ref)).has(target.volumeId);
      const done = await pins.recordConversion(ref, target, { volume, linked });
      return { resolution: await resolveRef(ref), done };
    },

    // Saves a Match the vision model confirmed, its Box in fractions of the
    // Image, where its entry could be cited, in the reference's parish:
    // null, or why it can't be. A dry run checks it and saves nothing.
    async saveMatch(
      ref: ChurchBookRef,
      match: Match,
      { dryRun = false } = {}
    ): Promise<{ rejected: string } | null> {
      const { volumeId, image } = match;
      const size = await images.sizeOf({ volumeId, image });
      if (size === null) {
        throw new Error(`No size for Image ${image} of Volume ${volumeId}`);
      }
      const box = inPixels(match.box, size);
      const archive = parishes.archiveOf(ref.parish);
      const checked = await images.imageToCite(
        { volumeId, image, box },
        archive === null ? [] : [archive]
      );
      if ('rejected' in checked) return checked;
      if (dryRun) return null;
      await pins.recordMatch(ref, {
        volumeId,
        volume: checked.volume,
        image,
        box
      });
      return null;
    },

    // Takes back the reference's Box at `at`, and gives its links as they
    // now resolve, its estimate or a pin left without a Box, with what it
    // did.
    async discardRef(ref: ChurchBookRef, at: BoxAt) {
      if (await onOldFilming(astia, at.volumeId)) {
        return { rejected: OLD_FILMING };
      }
      const done = await pins.recordDiscard(ref, at);
      if (done === null) {
        return { rejected: 'There is no box there to discard.' };
      }
      return { resolution: await resolveRef(ref), done };
    }
  };
}

export type Scans = ReturnType<typeof openScans>;

// A data folder's scans: its Volume facts, read and kept once for every
// dataset, with each dataset's Conversions and Matches, and its parishes.
export function openScanFolder(
  facts: VolumeFacts,
  options: { astia: Astia; parishes: Parishes; images: Images }
) {
  const { astia, parishes, images } = options;

  function pinsOf(db: Database) {
    return openPins(facts, openRecordLinks(db));
  }

  return {
    // A dataset's Scans, resolving with its Conversions and Matches.
    scans: (db: Database) =>
      openScans({ pins: pinsOf(db), astia, parishes, images }),

    // A dataset's references, as the rest of the Citations reach them.
    references: (db: Database) =>
      referencesOf(openScans({ pins: pinsOf(db), astia, parishes, images }), {
        db,
        links: openRecordLinks(db)
      }),

    // The pins on Astia's Images: the folder's, and each dataset's Conversions
    // and Matches, which a switch to a new filming leaves out alike.
    async kept(dbs: Database[]) {
      const linked = dbs.map((db) => pinsOf(db).linkedPins());
      return [await facts.kept(), ...linked];
    }
  };
}
