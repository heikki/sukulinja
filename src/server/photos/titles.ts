// The title and the description of a Photo (ADR-0045). The title is one line.
// The description is free text. A Photo has them whether or not it has Tags.
// Each changed text gets a Change on the Photo alone.

import type { Database } from 'bun:sqlite';

import type { NewChange } from '@/server/changes/changes';
import type { PhotoRow } from '@/shared/types';

import type { Photos } from './photos';
import { photoName } from './records';

// A failed change of the texts: 404 for a missing Photo.
export interface TitleRefused {
  refused: string;
  missing: boolean;
}

interface MediaRow {
  file_path: string;
  original_path: string | null;
}

export interface PhotoTexts {
  title: string | null;
  description: string | null;
}

export function openTitles(
  db: Database,
  photos: Photos,
  changed: (change: NewChange) => void
) {
  const mediaOf = db.prepare<MediaRow, [number]>(
    'SELECT file_path, original_path FROM media WHERE id = ?'
  );
  const update = db.prepare<null, [string | null, string | null, number]>(
    'UPDATE media SET title = ?, description = ? WHERE id = ?'
  );

  return {
    // Gives the Photo the title and the description. Null clears a text. The
    // result is the Photo after the change.
    describe(photoId: number, texts: PhotoTexts): PhotoRow | TitleRefused {
      const row = photos.photo(photoId);
      if (row === null) {
        return { refused: 'That photo no longer exists.', missing: true };
      }
      const photo = photoName(mediaOf.get(photoId)!);
      db.transaction(() => {
        update.run(texts.title, texts.description, photoId);
        for (const did of ['title', 'description'] as const) {
          if (row[did] === texts[did]) continue;
          changed({
            on: { photoId },
            what: { kind: 'photo', did, photo, was: row[did], now: texts[did] }
          });
        }
      })();
      return photos.photo(photoId)!;
    }
  };
}

export type Titles = ReturnType<typeof openTitles>;
