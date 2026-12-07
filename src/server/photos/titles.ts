// The details of a Photo: its title and description (ADR-0045), and its date
// and place (ADR-0047). The title is one line. The description is free text. A
// Photo has them whether or not it has Tags. Each changed detail gets a Change
// on the Photo alone. A new date can move the Photo on the Timeline.

import type { Database } from 'bun:sqlite';

import type { NewChange } from '@/server/changes/changes';
import { storedDate } from '@/shared/dates';
import type { PhotoRow } from '@/shared/types';

import type { Photos } from './photos';
import { photoName } from './records';
import type { Timeline } from './timeline';

// A failed change of the details: 404 for a missing Photo.
export interface TitleRefused {
  refused: string;
  missing: boolean;
}

interface MediaRow {
  file_path: string;
  original_path: string | null;
}

// `date` has the GEDCOM form, for example "ABT 1937".
export interface PhotoDetails {
  title: string | null;
  description: string | null;
  date: string | null;
  place: string | null;
}

// The details as the person types them. `date` has the form that the app
// shows, for example "n. 1937" (typedDate).
export interface TypedDetails extends Omit<PhotoDetails, 'date'> {
  date: string;
}

export function openTitles(
  db: Database,
  photos: Photos,
  timeline: Timeline,
  changed: (change: NewChange) => void
) {
  const mediaOf = db.prepare<MediaRow, [number]>(
    'SELECT file_path, original_path FROM media WHERE id = ?'
  );
  const update = db.prepare<
    null,
    [string | null, string | null, string | null, string | null, number]
  >(
    `UPDATE media SET title = ?, description = ?, date_text = ?, place = ?
     WHERE id = ?`
  );

  // Gives the Photo the details. Null clears a detail. The result is the Photo
  // after the change. A new date puts the Photo where the date allows it on the Timeline. With
  // `keepPlace`, the caller gives the whole order of the Timeline later.
  function describe(
    photoId: number,
    details: PhotoDetails,
    { keepPlace = false } = {}
  ): PhotoRow | TitleRefused {
    const row = photos.photo(photoId);
    if (row === null) {
      return { refused: 'That photo no longer exists.', missing: true };
    }
    const photo = photoName(mediaOf.get(photoId)!);
    const { title, description, date, place } = details;
    db.transaction(() => {
      update.run(title, description, date, place, photoId);
      if (row.date !== date && !keepPlace) timeline.placeByDate(photoId);
      for (const did of ['title', 'description', 'date', 'place'] as const) {
        if (row[did] === details[did]) continue;
        changed({
          on: { photoId },
          what: { kind: 'photo', did, photo, was: row[did], now: details[did] }
        });
      }
    })();
    return photos.photo(photoId)!;
  }

  return {
    describe,

    // Reads the typed date and gives the Photo the details. An empty date
    // clears the date. A date that the app cannot read is refused.
    edit(photoId: number, typed: TypedDetails): PhotoRow | TitleRefused {
      const row = photos.photo(photoId);
      if (row === null) {
        return { refused: 'That photo no longer exists.', missing: true };
      }
      const date = storedDate(typed.date, row.date);
      if ('rejected' in date) return { refused: date.rejected, missing: false };
      return describe(photoId, { ...typed, date: date.ok });
    }
  };
}

export type Titles = ReturnType<typeof openTitles>;
