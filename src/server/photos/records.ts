// The rows of the Photos. The Photo files and a sync from another dataset
// write through these functions. The add and the delete of a Photo write their
// Change here. The links of people on a Photo are in links.ts.

import type { Database } from 'bun:sqlite';

import type { NewChange } from '@/server/changes/changes';
import { deleteSource } from '@/server/common/database/records';

// The name of a Photo for the user: the name of its original file.
export function photoName(m: {
  original_path: string | null;
  file_path: string;
}) {
  const path = (m.original_path ?? m.file_path).split(/[?#]/u)[0]!;
  const name =
    path
      .split('/')
      .filter((p) => p !== '')
      .at(-1) ?? path;
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

export interface PhotoMedia {
  file_path: string;
  format: string | null;
  original_path: string | null;
}

type Values = Array<string | number | null>;

// The xref of a source that the app made for an Origin, by its number. The
// export keeps the xref, so an import of that export keeps it too. Then the
// source still goes with its last Photo, as in the dataset of the export.
export function originXref(n: number) {
  return `@ORIGIN_${n}@`;
}

const ORIGIN_XREF = /^@ORIGIN_\d+@$/u;

// Deletes the source of an Origin that nothing uses now: no Photo, Citation or
// Entry. So an Origin with no Photos goes, also a mistyped one (ADR-0044).
// Only a source that the app made for an Origin goes. Another source belongs
// to the tree, so it stays.
export function removeUnusedOrigin(db: Database, sourceId: number) {
  const row = db
    .query<{ xref: string; n: number }, [number]>(
      `SELECT xref, (SELECT COUNT(*) FROM media WHERE source_id = s.id)
         + (SELECT COUNT(*) FROM citations WHERE source_id = s.id)
         + (SELECT COUNT(*) FROM entries WHERE source_id = s.id) AS n
       FROM sources s WHERE id = ?`
    )
    .get(sourceId);
  if (row?.n === 0 && ORIGIN_XREF.test(row.xref)) deleteSource(db, sourceId);
}

export function photoRecords(db: Database, changed: (c: NewChange) => void) {
  const insert = db.prepare<{ id: number }, Values>(
    `INSERT INTO media (file_path, format, original_path, timeline)
     VALUES (?, ?, ?, (SELECT COALESCE(MAX(timeline) + 1, 0) FROM media))
     RETURNING id`
  );
  // Its links go with it (ON DELETE CASCADE). Its Changes stay on their person
  // (ON DELETE SET NULL).
  const remove = db.prepare<null, [number]>('DELETE FROM media WHERE id = ?');
  const originOf = db.prepare<{ source_id: number | null }, [number]>(
    'SELECT source_id FROM media WHERE id = ?'
  );
  return {
    // The result is the id of the new Photo. It is last on the Timeline.
    add(m: PhotoMedia): number {
      const { id } = insert.get(m.file_path, m.format, m.original_path)!;
      changed({
        on: { photoId: id },
        what: { kind: 'photo', did: 'add', photo: photoName(m) }
      });
      return id;
    },
    // `people` is the number of people on the Photo. The file stays.
    remove(
      id: number,
      m: Pick<PhotoMedia, 'file_path' | 'original_path'>,
      people: number
    ) {
      const origin = originOf.get(id)?.source_id ?? null;
      remove.run(id);
      if (origin !== null) removeUnusedOrigin(db, origin);
      changed({
        on: null,
        what: { kind: 'photo', did: 'delete', photo: photoName(m), people }
      });
    }
  };
}

export type PhotoRecords = ReturnType<typeof photoRecords>;
