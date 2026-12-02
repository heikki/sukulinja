// Resolves the Astia Links of the MyHeritage Church-book references on demand.
// It also saves each location of a reference: a Conversion, a Match or a
// Discard. First you open it for a data folder, whose Page pins and Record
// ranges all datasets share. Then you open it for a dataset, whose citations
// hold its Conversions and Matches.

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

// The pins that resolution reads, without Reference pins. Thus a reference
// links by its cited Book, not by its earlier pin.
async function byBook(pins: PinStore) {
  return { volumes: (await pins.snapshot()).volumes, references: {} };
}

// Changes the Box of a reading to pixels of the full-size Image.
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

// Sorts by the first year. A Volume with years that the app cannot read goes
// last.
function byYears(a: Volume, b: Volume) {
  return (a.years?.from ?? Infinity) - (b.years?.from ?? Infinity);
}

// Resolves the references of a dataset with the saved pins, against the given
// Astia. Each reference resolves in the archive of its parish. `images` tells
// where a Match can be saved, the same as where an entry can be cited.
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
  // Resolves the reference in the archive of its parish, with `snapshot`.
  async function resolveIn(ref: ChurchBookRef, snapshot: Pins) {
    const archiveId = parishes.archiveOf(ref.parish);
    return await resolveChurchBookRef(astia, ref, snapshot, archiveId);
  }

  // The Volumes of every series of the parish of the reference. A person can
  // choose another Volume from them.
  async function parishVolumes(ref: ChurchBookRef) {
    const archiveId = parishes.archiveOf(ref.parish);
    return archiveId === null ? [] : await astia.archiveVolumes(archiveId);
  }

  // Resolves the reference with the saved pins. A failed request to Astia gives
  // an Unlinked reason for now. Any other error is a bug, and the function
  // throws it again.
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

    // The data that resolution reads: the Volume facts of the folder, with the
    // Conversions and Matches of the dataset on top.
    snapshot: async () => await pins.snapshot(),

    // The Conversions and Matches of the dataset in the form of their pins.
    linkedPins: () => pins.linkedPins(),

    // The stamp changes when the resolution of the references can change. This
    // happens after a save, a new list of a Volume, or a spelling that links to
    // another archive.
    stamp: async () =>
      `${await pins.stamp()}/${astia.refreshed()}/${parishes.stamp()}`,

    // The Volumes that each reference links, in the parish archive. A reference
    // in another parish gets none. The function never resolves such a
    // reference, because it would crawl the Volumes of that parish from Astia.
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

    // The Link of each reference in the Volume, or null when the reference
    // resolves to another Volume. All results are null when the Volume is in
    // none of their parishes. The function resolves only the references of the
    // parish of the Volume. A reference of another parish would crawl its
    // Volumes from Astia.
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

    // The Volumes that the resolution links a reference to, by its cited Book.
    // Each Volume has its Image count, its years, and its linked Image, if any.
    // Vision Match searches in these Volumes.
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

    // The digitized Volumes of the parish that can hold a reference. The
    // Volumes of its cited Book come first, and in them the Volumes that it
    // links by that Book.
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

    // Saves a Conversion at a target that the Citations checked as citable.
    // `volume` is the label of the Volume. The result gives the Links of the
    // reference after the save, and tells what the function did.
    async convertRef(
      ref: ChurchBookRef,
      target: ConversionTarget,
      volume: string
    ) {
      const linked = (await linkedVolumes(ref)).has(target.volumeId);
      const done = await pins.recordConversion(ref, target, { volume, linked });
      return { resolution: await resolveRef(ref), done };
    },

    // Saves a Match that the vision model confirmed. Its Box is in fractions of
    // the Image. The entry must be citable, in the parish of the reference. The
    // result is null, or the reason why the Match cannot be saved. A dry run
    // only checks and saves nothing.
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

    // Removes the Box of the reference at `at`. The result gives the Links
    // after the change: the estimate, or a pin with no Box. It also tells what
    // the function did.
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

// Opens the scans of a data folder. The module reads its Volume facts one time
// for all datasets. It adds the Conversions and Matches of each dataset, and
// the parishes.
export function openScanFolder(
  facts: VolumeFacts,
  options: { astia: Astia; parishes: Parishes; images: Images }
) {
  const { astia, parishes, images } = options;

  function pinsOf(db: Database) {
    return openPins(facts, openRecordLinks(db));
  }

  return {
    // The Scans of a dataset, which resolve with its Conversions and Matches.
    scans: (db: Database) =>
      openScans({ pins: pinsOf(db), astia, parishes, images }),

    // The references of a dataset, in the form that the rest of the Citations
    // code uses.
    references: (db: Database) =>
      referencesOf(openScans({ pins: pinsOf(db), astia, parishes, images }), {
        db,
        links: openRecordLinks(db)
      }),

    // The pins on Astia Images: the pins of the folder, and the Conversions and
    // Matches of each dataset. A switch to a new filming leaves out all of them
    // in the same way.
    async kept(dbs: Database[]) {
      const linked = dbs.map((db) => pinsOf(db).linkedPins());
      return [await facts.kept(), ...linked];
    }
  };
}
