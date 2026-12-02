// The checks for every Citation of an Image of a Volume. Is the Volume in the
// church books of the tree? Did Astia scan it again? Which file does the Image
// have? Is the Box on the Image? Does this computer keep the Image of an
// offloaded Volume?

import type { Box, Years } from '@/common/types';

import { archiveAmong } from './astia/archives';
import { AstiaError, viewerUrls } from './astia/astia';
import type { Astia, ImageRef } from './astia/astia';
import type { Viewport } from './astia/jpeg';
import type { Parishes } from './astia/parishes';
import { openDatasetArchives } from './dataset-archives';

// The size of the full-size Image in pixels, or null when it is not known.
export type ImageSizeOf = (at: ImageRef) => Promise<Viewport | null>;

export function unknownSize() {
  return Promise.resolve(null);
}

// Gives a Box in whole pixels with a width and height above zero. When the size
// of the Image is known, the Box stays inside it.
export function onImage(box: Box, size: Viewport | null) {
  const { left, top, width, height } = box;
  return (
    [left, top, width, height].every(Number.isInteger) &&
    left >= 0 &&
    top >= 0 &&
    width > 0 &&
    height > 0 &&
    (size === null ||
      (left + width <= size.width && top + height <= size.height))
  );
}

export const OFF_IMAGE =
  'The entry box must lie on the Image, in whole pixels.';

export const OFFLOADED =
  'The volume is offloaded: only its cited images can be cited.';

// True when this computer keeps the Image. It keeps every Image of a Volume
// that is not offloaded, and the kept Images of an offloaded Volume.
export type ImageKept = (at: ImageRef) => Promise<boolean>;

function everyKept() {
  return Promise.resolve(true);
}

export const OLD_FILMING =
  'Astia has re-scanned this Volume. It can be changed once switched to the new filming.';

// True when the cached list of the Volume is of a filming that Astia replaced.
// A peek in this run, or a kept result from an earlier run, tells this. The
// Volume is read-only until the switch, because the switch would leave out new
// data on it. A new scan changes every file id, so the first file id tells.
export async function onOldFilming(astia: Astia, volumeId: string) {
  const first = (await astia.volumeImages(volumeId))[0];
  return first !== undefined && (await astia.isGone(volumeId, first));
}

// The file of the Image `at` among the `files` of the Volume. When `fileId` is
// given, the file is of its filming. Else the result is the reason for no file.
function fileOf(
  files: string[],
  at: { image: number; fileId?: string }
): { fileId: string } | { rejected: string } {
  const { image } = at;
  if (!Number.isInteger(image) || image < 1 || image > files.length) {
    return { rejected: `The volume has images 1–${files.length}.` };
  }
  const fileId = files[image - 1]!;
  if (at.fileId !== undefined && fileId !== at.fileId) {
    return { rejected: "That isn't the Image's file in Astia." };
  }
  return { fileId };
}

// The Images of the given Astia, in the archives of the parishes. `sizeOf`
// finds a Box past the edges of its Image. `kept` finds an Image that an
// offloaded Volume does not keep. Without them, these checks always pass.
export function openImages({
  astia,
  parishes,
  sizeOf = unknownSize,
  kept = everyKept
}: {
  astia: Astia;
  parishes: Parishes;
  sizeOf?: ImageSizeOf;
  kept?: ImageKept;
}) {
  return {
    // The parish archives of the church books of a dataset, in order.
    archivesOf: openDatasetArchives(astia, parishes),

    // The archive of every parish, cited or not. An entry can be cited from
    // these.
    parishArchives: () => parishes.archives(),

    // The Astia viewer URL for each Image of the Volume, in order.
    async urlsOf(volumeId: string) {
      return await viewerUrls(astia, volumeId);
    },

    // Asks Astia for the titles and Volumes of the archives, one archive at a
    // time. So a request of the app waits behind one of these at most. The app
    // asks for the Images of a Volume when it needs them. The module keeps each
    // answer on disk. It stops with no error at the first failure, and the app
    // asks again in use.
    async warmUp(archiveIds: string[]) {
      try {
        for (const archiveId of archiveIds) {
          // eslint-disable-next-line no-await-in-loop -- one at a time, behind the app's own
          await Promise.all([
            astia.archiveTitle(archiveId),
            astia.archiveVolumes(archiveId)
          ]);
        }
      } catch {
        // The app does not need to answer this failure.
      }
    },

    sizeOf,

    // The Astia title of the archive, or null when Astia does not give it.
    async titleOf(archiveId: string) {
      return await astia.archiveTitle(archiveId);
    },

    // The title of the archive that holds the Volume, as a Link names it. The
    // function looks among the `archives`. The result is null when none holds
    // it, or when Astia does not answer.
    async archiveTitleOf(volumeId: string, archives: string[]) {
      try {
        const archive = await archiveAmong(astia, volumeId, archives);
        return archive === null ? null : await astia.archiveTitle(archive);
      } catch (err) {
        if (err instanceof AstiaError) return null;
        throw err;
      }
    },

    // The place and the years of the Volume. The place is the parish of the
    // archive that holds it, by the first name of the parish ("Juva"). The
    // years come from its label. The function looks among the `archives`. Each
    // value is null when no archive holds it, the label has no years, or Astia
    // does not answer.
    async volumeWhere(
      volumeId: string,
      archives: string[]
    ): Promise<{ parish: string | null; years: Years | null }> {
      try {
        const archive = await archiveAmong(astia, volumeId, archives);
        if (archive === null) return { parish: null, years: null };
        const parish = parishes.all().find((p) => p.archiveId === archive);
        const volume = (await astia.archiveVolumes(archive)).find(
          (v) => v.id === volumeId
        );
        return {
          parish: parish?.spellings[0] ?? null,
          years: volume?.years ?? null
        };
      } catch (err) {
        if (err instanceof AstiaError) return { parish: null, years: null };
        throw err;
      }
    },

    // Gives the label of the Volume of a cited entry and the file id of the
    // Image, or the reason for a refusal. The entry is a Box on an Image of the
    // filming of `fileId`, or of the current filming. The Volume must be in one
    // of the `archives`. For an offloaded Volume, this computer must keep the
    // Image. Every Citation of an Image passes this check, from the app or
    // converted.
    async imageToCite(
      at: { volumeId: string; image: number; fileId?: string; box: Box },
      archives: string[]
    ): Promise<{ volume: string; fileId: string } | { rejected: string }> {
      const { volumeId, image } = at;
      const archive = await archiveAmong(astia, volumeId, archives);
      const volume =
        archive === null
          ? undefined
          : (await astia.archiveVolumes(archive)).find(
              (v) => v.id === volumeId
            );
      if (volume === undefined) {
        return { rejected: "That Volume isn't in this tree's church books." };
      }
      if (await onOldFilming(astia, volumeId)) {
        return { rejected: OLD_FILMING };
      }
      const file = fileOf(await astia.volumeImages(volumeId), at);
      if ('rejected' in file) return file;
      const { fileId } = file;
      if (!onImage(at.box, await sizeOf({ volumeId, image }))) {
        return { rejected: OFF_IMAGE };
      }
      if (!(await kept({ volumeId, image }))) {
        return { rejected: OFFLOADED };
      }
      return { volume: volume.label, fileId };
    },

    // True when a Re-scan replaced the file of the Image. Then the kept list of
    // the Volume gives the Image another file. The function asks Astia nothing,
    // so the result is false for a Volume with no kept list.
    async replaced(at: { volumeId: string; image: number; fileId: string }) {
      const files = await astia.cachedImages(at.volumeId);
      return files !== null && files[at.image - 1] !== at.fileId;
    }
  };
}

export type Images = ReturnType<typeof openImages>;
