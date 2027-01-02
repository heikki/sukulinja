// Replaces the file of a Photo with a new version, for example a scan with a
// higher resolution or a retouched copy (ADR-0048). The Photo keeps its
// details, its links and its place on the Timeline. The app first compares the
// new version with the old file (`match`), and finds how the old picture lies
// on the new one. Then the replace moves each Box with that fit. The old file
// stays in the media folder.

import type { Database } from 'bun:sqlite';
import { join } from 'node:path';

import type { NewChange } from '@/server/changes/changes';
import { cropBox } from '@/server/common/database/crop';
import type { CropColumns } from '@/server/common/database/crop';
import { removeMediaFile } from '@/server/common/database/media-files';
import { readPng } from '@/server/common/png';
import type { PhotoFit, PhotoMatch, PhotoRow } from '@/shared/types';

import { sameThing } from './detail';
import type { Photos } from './photos';
import { openPictureFiles } from './picture-files';
import type { PhotoRefused } from './picture-files';
import { photoName } from './records';
import { fitBox, register, SAME, SURE } from './register';
import type { Gray } from './register';

// The comparison uses pictures with a long side of this many pixels at most.
const COMPARED = 512;

const NO_PHOTO: PhotoRefused = { refused: 'photo not found', missing: true };

interface Size {
  width: number;
  height: number;
}

// The result is the grey picture of the file at the compared size. It also
// gives the size of the file as the app shows it, after the EXIF orientation.
// The result is null when Bun cannot read the file.
async function grayOf(
  path: string
): Promise<{ gray: Gray; size: Size } | null> {
  try {
    const meta = await new Bun.Image(path).metadata();
    const png = await new Bun.Image(path)
      .resize(COMPARED, COMPARED, { fit: 'inside', withoutEnlargement: true })
      .png({ compressionLevel: 0 })
      .bytes();
    const raw = readPng(png);
    // The metadata gives the size before the orientation. A turn of a quarter
    // changes the long side.
    const turnedFile =
      meta.width >= meta.height !== raw.width >= raw.height &&
      meta.width !== meta.height;
    const size = turnedFile
      ? { width: meta.height, height: meta.width }
      : { width: meta.width, height: meta.height };
    const pixels = new Float32Array(raw.width * raw.height);
    const c = raw.channels;
    for (let i = 0; i < pixels.length; i++) {
      const p = i * c;
      pixels[i] =
        c >= 3
          ? 0.299 * raw.pixels[p]! +
            0.587 * raw.pixels[p + 1]! +
            0.114 * raw.pixels[p + 2]!
          : raw.pixels[p]!;
    }
    return { gray: { width: raw.width, height: raw.height, pixels }, size };
  } catch {
    return null;
  }
}

// The fit of the old picture on the new one, and how sure the app is of it. Two
// different pictures can have a good score, but their details do not agree.
function compared(
  old: { gray: Gray; size: Size },
  now: { gray: Gray; size: Size }
): Pick<PhotoMatch, 'fit' | 'match'> {
  const found = register(old.gray, old.size, now.gray, now.size);
  if (found !== null && found.score >= SAME) {
    const same = sameThing(old, now, found.fit);
    const sure = same === 'yes' && found.score >= SURE;
    if (same !== 'no') {
      return { fit: found.fit, match: sure ? 'sure' : 'unsure' };
    }
  }
  // Another picture keeps each Box at the same place, as a part of the width.
  const scale = now.size.width / old.size.width;
  return { fit: { turn: 0, scale, x: 0, y: 0 }, match: 'other' };
}

// The two files as grey pictures, or null when Bun cannot read one of them.
async function bothGray(mediaDir: string, oldPath: string, newPath: string) {
  const [old, now] = await Promise.all([
    grayOf(join(mediaDir, oldPath)),
    grayOf(join(mediaDir, newPath))
  ]);
  return old === null || now === null ? null : { old, now };
}

export function openPhotoVersions(
  db: Database,
  mediaDir: string,
  photos: Photos,
  changed: (change: NewChange) => void
) {
  const mediaOf = db.prepare<
    { file_path: string; original_path: string | null },
    [number]
  >('SELECT file_path, original_path FROM media WHERE id = ?');
  const pictures = openPictureFiles(db, mediaDir);
  // The links of the Photo with a whole Box, of any kind: person, family,
  // Fact or Citation.
  const boxedLinks = db.prepare<CropColumns & { id: number }, [number]>(
    `SELECT id, crop_top, crop_left, crop_width, crop_height FROM media_links
     WHERE media_id = ? AND crop_top IS NOT NULL AND crop_left IS NOT NULL
       AND crop_width IS NOT NULL AND crop_height IS NOT NULL`
  );
  const setFile = db.prepare<null, [string, string | null, string, number]>(
    'UPDATE media SET file_path = ?, format = ?, original_path = ? WHERE id = ?'
  );
  const setCrop = db.prepare<
    null,
    [number | null, number | null, number | null, number | null, number]
  >(
    `UPDATE media_links
     SET crop_top = ?, crop_left = ?, crop_width = ?, crop_height = ?
     WHERE id = ?`
  );

  // Moves each Box on the Photo with the fit. A Box that falls outside the new
  // version goes.
  function moveBoxes(photoId: number, fit: PhotoFit, from: Size, to: Size) {
    for (const link of boxedLinks.all(photoId)) {
      const moved = fitBox(cropBox(link)!, fit, from, to);
      setCrop.run(
        moved?.top ?? null,
        moved?.left ?? null,
        moved?.width ?? null,
        moved?.height ?? null,
        link.id
      );
    }
  }

  // Refuses a file whose content the dataset has.
  function alreadyHere(had: number, photoId: number): PhotoRefused {
    return {
      refused:
        had === photoId
          ? 'This is the same file as the photo'
          : 'The dataset already has this picture as another photo',
      missing: false
    };
  }

  return {
    // Stores the new version and compares it with the Photo. The Photo does
    // not change yet.
    async match(
      photoId: number,
      name: string,
      bytes: Uint8Array
    ): Promise<PhotoMatch | PhotoRefused> {
      const photo = photos.photo(photoId);
      const media = mediaOf.get(photoId);
      if (photo === null || media === null) return NO_PHOTO;
      const file = await pictures.take(name, bytes);
      if ('refused' in file) return file;
      if ('mediaId' in file) return alreadyHere(file.mediaId, photoId);
      const { path } = file;
      const both = await bothGray(mediaDir, media.file_path, path);
      if (both === null) {
        // No Photo uses the new file, so it goes.
        await removeMediaFile(path, mediaDir);
        return { refused: "Couldn't read the picture", missing: false };
      }
      const { fit, match } = compared(both.old, both.now);
      const [from, to] = [both.old.size, both.now.size];
      const people = photo.people.map((p) => ({
        personId: p.personId,
        box: p.box === null ? null : fitBox(p.box, fit, from, to)
      }));
      return { path, name, fit, match, people };
    },

    // Gives the Photo the stored new version, and moves each Box with the fit.
    async replace(
      photoId: number,
      { path, name, fit }: { path: string; name: string; fit: PhotoFit }
    ): Promise<PhotoRow | PhotoRefused> {
      const file = pictures.stored(path, name);
      if ('refused' in file) return file;
      const media = mediaOf.get(photoId);
      if (media === null) return NO_PHOTO;
      if ('mediaId' in file) return alreadyHere(file.mediaId, photoId);
      const both = await bothGray(mediaDir, media.file_path, path);
      if (both === null) return { refused: 'file not found', missing: true };
      const original = encodeURIComponent(name);
      db.transaction(() => {
        moveBoxes(photoId, fit, both.old.size, both.now.size);
        setFile.run(path, file.format, original, photoId);
        changed({
          on: { photoId },
          what: {
            kind: 'photo',
            did: 'replace',
            photo: photoName({ original_path: original, file_path: path }),
            was: photoName(media)
          }
        });
      })();
      return photos.photo(photoId)!;
    }
  };
}

export type PhotoVersions = ReturnType<typeof openPhotoVersions>;
