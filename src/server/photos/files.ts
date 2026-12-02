// Adds a picture from disk as a Photo, and deletes a Photo with its file. A new
// Photo has no link until a person gets a Tag in it. A delete of a Photo
// removes all its links, both Tags and import links (ADR-0021: nothing brings
// it back). When the Photo was a portrait, the next Photo of that person
// becomes the portrait. Each action is a Change on nothing that names the Photo
// by its file name, because the Photo is gone or has no link.

import type { Database } from 'bun:sqlite';
import { extname } from 'node:path';

import type { AddedPhoto } from '@/common/types';

import type { NewChange } from '../changes/changes';
import { removeMediaFile, storeMediaFile } from '../datasets/media-files';
import { mimeOf } from '../gedcom/media-refs';
import type { Photos } from './photos';
import { photoName } from './tags';
import { removeThumbnail } from './thumbs';

// The picture types of a Photo: the types that the Photo viewer shows.
const PICTURES = new Set([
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
  photos: Photos,
  changed: (change: NewChange) => void
) {
  const stored = db.prepare<{ id: number }, [string]>(
    'SELECT id FROM media WHERE file_path = ?'
  );
  const insert = db.prepare<{ id: number }, [string, string, string]>(
    `INSERT INTO media (file_path, format, original_path) VALUES (?, ?, ?)
     RETURNING id`
  );
  const mediaOf = db.prepare<
    { file_path: string; original_path: string | null },
    [number]
  >('SELECT file_path, original_path FROM media WHERE id = ?');
  const removeLinkNotes = db.prepare<null, [number]>(
    `DELETE FROM notes WHERE owner_type = 'media_link' AND owner_id IN
       (SELECT id FROM media_links WHERE media_id = ?)`
  );
  // Its links go with it (ON DELETE CASCADE). Its Changes stay on their person
  // (ON DELETE SET NULL).
  const remove = db.prepare<null, [number]>('DELETE FROM media WHERE id = ?');

  return {
    // Adds the picture as a Photo with no link. `name` is its file name. When
    // the dataset has the same file, the function finds that Photo.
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
      const { id } = db.transaction(() => {
        const row = insert.get(path, format, encodeURIComponent(name))!;
        changed({ on: null, what: { kind: 'photo', did: 'add', photo: name } });
        return row;
      })();
      return { photo: photos.photo(id)!, already: false };
    },

    // Deletes the Photo, its links and its file. The result is the people that
    // were on it.
    async remove(photoId: number): Promise<number[] | PhotoRefused> {
      const photo = photos.photo(photoId);
      const media = photo === null ? null : mediaOf.get(photoId);
      if (photo === null || media === null) {
        return { refused: 'photo not found', missing: true };
      }
      const people = photo.people.map((p) => p.personId);
      db.transaction(() => {
        removeLinkNotes.run(photoId);
        remove.run(photoId);
        changed({
          on: null,
          what: {
            kind: 'photo',
            did: 'delete',
            photo: photoName(media),
            people: people.length
          }
        });
      })();
      await removeMediaFile(media.file_path, mediaDir);
      await removeThumbnail(mediaDir, media.file_path);
      return people;
    }
  };
}

export type PhotoFiles = ReturnType<typeof openPhotoFiles>;
