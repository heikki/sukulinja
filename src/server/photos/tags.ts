// Tags people in a Photo (ADR-0017, ADR-0020). A Tag is the media link of the
// person to the Photo with their Box, and every Box is a Tag. A new, moved or
// removed Tag is a Change on the person. A removed Tag also removes the link
// that the import made, so the person leaves the Photo. The portrait choice puts the Tag
// first among the links of the person, because GEDCOM 7 takes the first as
// preferred.
//
// A related person has a link to the Photo with no Box (ADR-0046). For example,
// the Photo shows their funeral. A new Tag of a related person gives their
// link the Box. A new or removed related person is a Change on the person.

import type { Database } from 'bun:sqlite';

import type { NewChange } from '@/server/changes/changes';
import type { Box, PhotoRow } from '@/shared/types';

import type { Photos } from './photos';
import { photoName, photoRecords } from './records';

// A failed Tag: 404 for missing data, else 400.
export interface TagRefused {
  refused: string;
  missing: boolean;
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
  const linkOf = db.prepare<{ id: number }, [number, number]>(
    `SELECT id FROM media_links
     WHERE media_id = ? AND scope_type = 'person' AND scope_id = ?
     ORDER BY crop_top IS NULL, id`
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
  const insertPlain = db.prepare<null, [number, number, number, number]>(
    `INSERT INTO media_links (media_id, scope_type, scope_id, object_order,
       sort_order)
     VALUES (?, 'person', ?, ?, ?)`
  );
  const move = db.prepare<null, [number, number, number, number, number]>(
    `UPDATE media_links
     SET crop_left = ?, crop_top = ?, crop_width = ?, crop_height = ?
     WHERE id = ?`
  );
  const records = photoRecords(db, changed);
  // The link comes first, and the others keep their order.
  const toFront = db.prepare<null, [number, number]>(
    `UPDATE media_links SET sort_order = ranked.n
     FROM (
       SELECT id,
         ROW_NUMBER() OVER (ORDER BY id = ?1 DESC, sort_order, id) - 1 AS n
       FROM media_links WHERE scope_type = 'person' AND scope_id = ?2
     ) AS ranked
     WHERE media_links.id = ranked.id`
  );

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
    // The result is the new Photo.
    tag(photoId: number, personId: number, box: Box): PhotoRow | TagRefused {
      if (!isBox(box)) return { refused: 'expected a box', missing: false };
      const at = found(photoId, personId);
      if ('refused' in at) return at;
      const { left, top, width, height } = box;
      const had = tagOf.get(photoId, personId);
      const plain = had ?? linkOf.get(photoId, personId);
      if (plain === null) {
        const { sort, object } = next.get(personId)!;
        insert.run(photoId, personId, object, left, top, width, height, sort);
      } else {
        move.run(left, top, width, height, plain.id);
      }
      changed({
        on: { personId, photoId },
        what: { kind: 'tag', photo: at.name, moved: had !== null }
      });
      return photos.photo(photoId)!;
    },

    // Removes the Tag and each other link of the person in the Photo, and gives
    // the new Photo. The Photo stays, with no link when nothing else links it.
    untag(photoId: number, personId: number): PhotoRow | TagRefused {
      const at = found(photoId, personId);
      if ('refused' in at) return at;
      const had = tagOf.get(photoId, personId);
      if (had === null) return { refused: 'tag not found', missing: true };
      records.unlinkPerson(photoId, personId);
      changed({
        on: { personId, photoId },
        what: { kind: 'untag', photo: at.name }
      });
      return photos.photo(photoId)!;
    },

    // Links the person to the Photo with no Box, and gives the new Photo. It
    // refuses a person who is already on the Photo.
    relate(photoId: number, personId: number): PhotoRow | TagRefused {
      const at = found(photoId, personId);
      if ('refused' in at) return at;
      if (linkOf.get(photoId, personId) !== null) {
        return { refused: 'already on the photo', missing: false };
      }
      const { sort, object } = next.get(personId)!;
      insertPlain.run(photoId, personId, object, sort);
      changed({
        on: { personId, photoId },
        what: { kind: 'relate', photo: at.name }
      });
      return photos.photo(photoId)!;
    },

    // Removes the link of a related person, and gives the new Photo. It
    // refuses a person with a Tag, because the removal of a Tag asks first.
    unrelate(photoId: number, personId: number): PhotoRow | TagRefused {
      const at = found(photoId, personId);
      if ('refused' in at) return at;
      if (tagOf.get(photoId, personId) !== null) {
        return { refused: 'the person has a tag', missing: false };
      }
      if (linkOf.get(photoId, personId) === null) {
        return { refused: 'link not found', missing: true };
      }
      records.unlinkPerson(photoId, personId);
      changed({
        on: { personId, photoId },
        what: { kind: 'unrelate', photo: at.name }
      });
      return photos.photo(photoId)!;
    },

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
