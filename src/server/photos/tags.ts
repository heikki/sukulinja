// Tags people in a Photo (ADR-0017, ADR-0020). A Tag is the media link of the
// person to the Photo with their Box, and every Box is a Tag. A new, moved or
// removed Tag is a Change on the person. When the import linked the person, a
// removed Tag leaves the link with no Box. The portrait choice puts the Tag
// first among the links of the person, because GEDCOM 7 takes the first as
// preferred.

import type { Database } from 'bun:sqlite';

import type { Box, PhotoRow } from '@/common/types';

import type { NewChange } from '../changes/changes';
import type { Photos } from './photos';

// A failed Tag: 404 for missing data, else 400.
export interface TagRefused {
  refused: string;
  missing: boolean;
}

// The file name of the Photo, as the Changes name it.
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

function isBox(box: Box) {
  const sides = [box.left, box.top, box.width, box.height];
  return (
    sides.every((n) => Number.isInteger(n) && n >= 0) &&
    box.width > 0 &&
    box.height > 0
  );
}

export function openTags(
  db: Database,
  photos: Photos,
  changed: (change: NewChange) => void
) {
  const mediaOf = db.prepare<
    { original_path: string | null; file_path: string },
    [number]
  >('SELECT original_path, file_path FROM media WHERE id = ?');
  const personExists = db.prepare<{ id: number }, [number]>(
    'SELECT id FROM persons WHERE id = ?'
  );
  const tagOf = db.prepare<{ id: number }, [number, number]>(
    `SELECT id FROM media_links
     WHERE media_id = ? AND scope_type = 'person' AND scope_id = ?
       AND crop_top IS NOT NULL`
  );
  // After the other photos of the person, in its own OBJE.
  const next = db.prepare<{ sort: number; object: number }, [number]>(
    `SELECT COALESCE(MAX(sort_order) + 1, 0) AS sort,
       COALESCE(MAX(object_order) + 1, 0) AS object
     FROM media_links WHERE scope_type = 'person' AND scope_id = ?`
  );
  const insert = db.prepare<
    null,
    [number, number, number, number, number, number, number, number]
  >(
    `INSERT INTO media_links (media_id, scope_type, scope_id, object_order,
       crop_left, crop_top, crop_width, crop_height, sort_order)
     VALUES (?, 'person', ?, ?, ?, ?, ?, ?, ?)`
  );
  const move = db.prepare<null, [number, number, number, number, number]>(
    `UPDATE media_links
     SET crop_left = ?, crop_top = ?, crop_width = ?, crop_height = ?
     WHERE id = ?`
  );
  const remove = db.prepare<null, [number]>(
    'DELETE FROM media_links WHERE id = ?'
  );
  // Numbers the links of the person again. The link comes first, and the others
  // keep their order.
  const toFront = db.prepare<null, [number, number]>(
    `UPDATE media_links SET sort_order = ranked.n
     FROM (
       SELECT id,
         ROW_NUMBER() OVER (ORDER BY id = ?1 DESC, sort_order, id) - 1 AS n
       FROM media_links WHERE scope_type = 'person' AND scope_id = ?2
     ) AS ranked
     WHERE media_links.id = ranked.id`
  );

  // The Photo and the person, or the reason that a Tag is not possible.
  function found(
    photoId: number,
    personId: number
  ): TagRefused | { name: string } {
    const media = photos.photo(photoId) === null ? null : mediaOf.get(photoId);
    if (media === null) return { refused: 'photo not found', missing: true };
    if (personExists.get(personId) === null) {
      return { refused: 'person not found', missing: true };
    }
    return { name: photoName(media) };
  }

  return {
    // Tags the person in the Photo at `box`, or moves their Tag there. The
    // result is the new Photo.
    tag(photoId: number, personId: number, box: Box): PhotoRow | TagRefused {
      if (!isBox(box)) return { refused: 'expected a box', missing: false };
      const at = found(photoId, personId);
      if ('refused' in at) return at;
      const { left, top, width, height } = box;
      const had = tagOf.get(photoId, personId);
      if (had === null) {
        const { sort, object } = next.get(personId)!;
        insert.run(photoId, personId, object, left, top, width, height, sort);
      } else {
        move.run(left, top, width, height, had.id);
      }
      changed({
        on: { personId, photoId },
        what: { kind: 'tag', photo: at.name, moved: had !== null }
      });
      return photos.photo(photoId)!;
    },

    // Removes the Tag of the person in the Photo, and gives the new Photo. The
    // Photo stays, with no link when nothing else links it.
    untag(photoId: number, personId: number): PhotoRow | TagRefused {
      const at = found(photoId, personId);
      if ('refused' in at) return at;
      const had = tagOf.get(photoId, personId);
      if (had === null) return { refused: 'tag not found', missing: true };
      remove.run(had.id);
      changed({
        on: { personId, photoId },
        what: { kind: 'untag', photo: at.name }
      });
      return photos.photo(photoId)!;
    },

    // Makes the Photo the portrait of the person, cropped to the Box of their
    // Tag. The result is the new Photo.
    choosePortrait(photoId: number, personId: number): PhotoRow | TagRefused {
      const at = found(photoId, personId);
      if ('refused' in at) return at;
      const had = tagOf.get(photoId, personId);
      if (had === null) return { refused: 'tag not found', missing: true };
      toFront.run(had.id, personId);
      changed({
        on: { personId, photoId },
        what: { kind: 'portrait', photo: at.name }
      });
      return photos.photo(photoId)!;
    }
  };
}

export type Tags = ReturnType<typeof openTags>;
