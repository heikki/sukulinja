// Adds a picture from disk as a Photo, and deletes a Photo with its file. A new
// Photo has no link until a person gets a Tag in it. A delete of a Photo
// removes all its links, both Tags and import links (ADR-0021: nothing brings
// it back). When the Photo was a portrait, the next Photo of that person
// becomes the portrait. Each action is a Change on nothing that names the Photo
// by its file name, because the Photo is gone or has no link. A title or a
// description in the file goes to the new Photo, with a Change for each.

import type { Database } from 'bun:sqlite';
import { extname } from 'node:path';

import type { NewChange } from '@/server/changes/changes';
import {
  removeMediaFile,
  storeMediaFile
} from '@/server/common/database/media-files';
import { mimeOf } from '@/server/gedcom/media-refs';
import type { AddedPhoto } from '@/shared/types';

import { embeddedDetails } from './embedded';
import type { Photos } from './photos';
import { photoRecords } from './records';
import { removeThumbnail } from './thumbs';
import type { Titles } from './titles';

// The formats of the files that can be Photos.
export const PICTURES = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/heic',
  'image/heif'
]);

// A failed add or delete: 404 for missing data, else 400.
export interface PhotoRefused {
  refused: string;
  missing: boolean;
}

export function openPhotoFiles(
  db: Database,
  mediaDir: string,
  { photos, titles }: { photos: Photos; titles: Titles },
  changed: (change: NewChange) => void
) {
  const stored = db.prepare<{ id: number }, [string]>(
    'SELECT id FROM media WHERE file_path = ?'
  );
  const mediaOf = db.prepare<
    { file_path: string; original_path: string | null },
    [number]
  >('SELECT file_path, original_path FROM media WHERE id = ?');
  const records = photoRecords(db, changed);

  return {
    // `name` is its file name. When the dataset has the same file, the function
    // finds that Photo.
    async add(
      name: string,
      bytes: Uint8Array
    ): Promise<AddedPhoto | PhotoRefused> {
      const ext = extname(name).toLowerCase();
      const format = mimeOf(ext.slice(1));
      if (format === null || !PICTURES.has(format)) {
        return { refused: `${name} isn't a picture`, missing: false };
      }
      const path = await storeMediaFile(bytes, ext, mediaDir);
      const had = stored.get(path);
      if (had !== null) {
        return { photo: photos.photo(had.id)!, already: true };
      }
      const { title, description } = embeddedDetails(bytes);
      const id = db.transaction(() => {
        const added = records.add({
          file_path: path,
          format,
          original_path: encodeURIComponent(name)
        });
        if (title !== null || description !== null) {
          titles.describe(added, {
            title,
            description,
            date: null,
            place: null
          });
        }
        return added;
      })();
      return { photo: photos.photo(id)!, already: false };
    },

    // The result is the people that were on it.
    async remove(photoId: number): Promise<number[] | PhotoRefused> {
      const photo = photos.photo(photoId);
      const media = photo === null ? null : mediaOf.get(photoId);
      if (photo === null || media === null) {
        return { refused: 'photo not found', missing: true };
      }
      const people = photo.people.map((p) => p.personId);
      db.transaction(() => {
        records.remove(photoId, media, people.length);
      })();
      await removeMediaFile(media.file_path, mediaDir);
      await removeThumbnail(mediaDir, media.file_path);
      return people;
    }
  };
}

export type PhotoFiles = ReturnType<typeof openPhotoFiles>;
