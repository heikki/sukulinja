// Replaces the file of a Photo with a new version, for example a scan with a
// higher resolution or a retouched copy (ADR-0048). The Photo keeps its
// details, its links and its place on the Timeline. The app first compares the
// new version with the old file (`match`), and finds how the old picture lies
// on the new one. Then the replace moves each Box with that fit. The old file
// stays in the media folder.

import type { Database } from 'bun:sqlite';
import { extname, join } from 'node:path';

import type { NewChange } from '@/server/changes/changes';
import {
  removeMediaFile,
  storeMediaFile
} from '@/server/common/database/media-files';
import { readPng } from '@/server/common/png';
import { mimeOf } from '@/server/gedcom/media-refs';
import type { Box, PhotoFit, PhotoMatch, PhotoRow } from '@/shared/types';

import { sameThing } from './detail';
import { PICTURES } from './files';
import type { PhotoRefused } from './files';
import type { Photos } from './photos';
import { photoName } from './records';
import { fitBox, register, SAME, SURE } from './register';
import type { Gray } from './register';

// The comparison uses pictures with a long side of this many pixels at most.
const COMPARED = 512;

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

// The name of a media file with no extension: the hash of its content.
function hashOf(path: string) {
  const dot = path.lastIndexOf('.');
  return dot === -1 ? path : path.slice(0, dot);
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

interface CropRow {
  id: number;
  crop_top: number;
  crop_left: number;
  crop_width: number;
  crop_height: number;
}

function boxOf(r: CropRow): Box {
  return {
    left: r.crop_left,
    top: r.crop_top,
    width: r.crop_width,
    height: r.crop_height
  };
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
  // A file with the same content has the same hash in its name, with any
  // extension.
  const sameContent = db.prepare<{ id: number }, [string]>(
    "SELECT id FROM media WHERE file_path LIKE ? || '.%'"
  );
  // The links of the Photo with a whole Box, of any kind: person, family,
  // Fact or Citation.
  const boxedLinks = db.prepare<CropRow, [number]>(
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
      const moved = fitBox(boxOf(link), fit, from, to);
      setCrop.run(
        moved?.top ?? null,
        moved?.left ?? null,
        moved?.width ?? null,
        moved?.height ?? null,
        link.id
      );
    }
  }

  // The checks of both steps. The result is the stored file of the Photo, or
  // the refusal.
  function check(photoId: number, path: string) {
    const media = mediaOf.get(photoId);
    if (media === null) return { refused: 'photo not found', missing: true };
    const hash = hashOf(path);
    if (hashOf(media.file_path) === hash) {
      return { refused: 'This is the same file as the photo', missing: false };
    }
    if (sameContent.get(hash) !== null) {
      return {
        refused: 'The dataset already has this picture as another photo',
        missing: false
      };
    }
    return media;
  }

  return {
    // Stores the new version and compares it with the Photo. The Photo does
    // not change yet.
    async match(
      photoId: number,
      name: string,
      bytes: Uint8Array
    ): Promise<PhotoMatch | PhotoRefused> {
      const ext = extname(name).toLowerCase();
      const format = mimeOf(ext.slice(1));
      if (format === null || !PICTURES.has(format)) {
        return { refused: `${name} isn't a picture`, missing: false };
      }
      const photo = photos.photo(photoId);
      if (photo === null) return { refused: 'photo not found', missing: true };
      const path = await storeMediaFile(bytes, ext, mediaDir);
      const media = check(photoId, path);
      if ('refused' in media) return media;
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
      // The file is a picture in the media folder, never a path to another
      // place.
      const format = mimeOf(extname(path).slice(1));
      if (path.includes('/') || path.includes('\\') || path.startsWith('.')) {
        return { refused: 'file not found', missing: true };
      }
      if (format === null || !PICTURES.has(format)) {
        return { refused: `${name} isn't a picture`, missing: false };
      }
      const media = check(photoId, path);
      if ('refused' in media) return media;
      const both = await bothGray(mediaDir, media.file_path, path);
      if (both === null) return { refused: 'file not found', missing: true };
      const original = encodeURIComponent(name);
      db.transaction(() => {
        moveBoxes(photoId, fit, both.old.size, both.now.size);
        setFile.run(path, format, original, photoId);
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
