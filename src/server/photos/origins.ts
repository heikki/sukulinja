// The Origin of a Photo: the source that the Photo came from, for example the
// photo album of an uncle (ADR-0044). The Photo cites the source, as GEDCOM 7
// lets an OBJE record cite one. A source is an Origin when a Photo cites it.
// Nothing else marks it.
//
// The person types the title of the Origin. A source with that title becomes
// the Origin. Else the app makes a new source with that title. A source that
// the app made goes with its last Photo. A Citation or an Entry keeps it.
// Each changed Photo gets a Change on nothing that names the Photo.

import type { Database } from 'bun:sqlite';

import type { NewChange } from '@/server/changes/changes';
import type { PhotoRow } from '@/shared/types';

import type { Photos } from './photos';
import { originXref, photoName, removeUnusedOrigin } from './records';

// A failed change of the Origin: 404 for a missing Photo.
export interface OriginRefused {
  refused: string;
  missing: boolean;
}

interface MediaRow {
  file_path: string;
  original_path: string | null;
  source_id: number | null;
}

export function openOrigins(
  db: Database,
  photos: Photos,
  changed: (change: NewChange) => void
) {
  const mediaOf = db.prepare<MediaRow, [number]>(
    'SELECT file_path, original_path, source_id FROM media WHERE id = ?'
  );
  // An imported title can have spaces at its ends, but a typed title has none.
  // The source with exactly this title comes first, then the oldest one. So the
  // choice stays the same.
  const titled = db.prepare<{ id: number }, [string]>(
    `SELECT id FROM sources WHERE TRIM(title) = TRIM(?1)
     ORDER BY title = ?1 DESC, id LIMIT 1`
  );
  const xrefTaken = db.prepare<{ id: number }, [string]>(
    'SELECT id FROM sources WHERE xref = ?'
  );
  const insert = db.prepare<{ id: number }, [string, string]>(
    'INSERT INTO sources (xref, title) VALUES (?, ?) RETURNING id'
  );
  const setSource = db.prepare<null, [number | null, number]>(
    'UPDATE media SET source_id = ? WHERE id = ?'
  );

  function newXref() {
    for (let n = 1; ; n += 1) {
      const xref = originXref(n);
      if (xrefTaken.get(xref) === null) return xref;
    }
  }

  function sourceFor(title: string) {
    return titled.get(title)?.id ?? insert.get(newXref(), title)!.id;
  }

  return {
    // Gives each Photo the Origin with `title`, or no Origin for null. The
    // result is the Photos after the change, in the given order.
    set(photoIds: number[], title: string | null): PhotoRow[] | OriginRefused {
      const rows = photoIds.map((id) => ({ id, row: photos.photo(id) }));
      if (rows.some((r) => r.row === null)) {
        return { refused: 'That photo no longer exists.', missing: true };
      }
      db.transaction(() => {
        const sourceId = title === null ? null : sourceFor(title);
        const left = new Set<number>();
        for (const { id, row } of rows) {
          const media = mediaOf.get(id)!;
          if (media.source_id === sourceId || row!.origin === title) continue;
          setSource.run(sourceId, id);
          if (media.source_id !== null) left.add(media.source_id);
          changed({
            on: { photoId: id },
            what: {
              kind: 'photo',
              did: 'origin',
              photo: photoName(media),
              was: row!.origin,
              now: title
            }
          });
        }
        for (const id of left) removeUnusedOrigin(db, id);
      })();
      return photoIds.map((id) => photos.photo(id)!);
    }
  };
}

export type Origins = ReturnType<typeof openOrigins>;
