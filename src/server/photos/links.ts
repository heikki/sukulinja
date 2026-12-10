// The links of people on Photos, and the Change that each write of them means.
// The Tags by hand and a sync from another dataset write through this module.
// So both tell the same Changes for the same difference.
//
// A link with a Box is a Tag (ADR-0020). A link without a Box is a related
// person (ADR-0046). The portrait of a person is their first link, so a Tag
// that becomes first makes a new portrait.

import type { Database } from 'bun:sqlite';

import type { NewChange } from '@/server/changes/changes';
import type { Box } from '@/shared/types';

// The fields of a link of a person on a Photo, other than its Photo and its
// person.
export const LINK_FIELDS = [
  'crop_top',
  'crop_left',
  'crop_width',
  'crop_height',
  'object_order',
  'sort_order'
] as const;

export type LinkFields = Record<
  (typeof LINK_FIELDS)[number],
  string | number | null
>;

type Values = Array<string | number | null>;

// The writes on the links of one person on one Photo.
export interface LinkWrites {
  // A new link after the other Photos of the person, in its own OBJE. With
  // null, the link has no Box.
  add: (box: Box | null) => void;
  setBox: (linkId: number, box: Box) => void;
  // Puts the link first among the links of the person. The others keep their
  // order.
  toFront: (linkId: number) => void;
  // Removes each link of the person on the Photo.
  unlinkAll: () => void;
  // A sync gives each field of a link.
  link: (fields: LinkFields) => void;
  relink: (linkId: number, fields: LinkFields) => void;
  unlink: (linkId: number) => void;
}

// What a person is on one Photo. `box` is the Box of their Tag as text, or
// null with no Tag. `first` tells that their Tag is their portrait.
interface OnPhoto {
  box: string | null;
  related: boolean;
  first: boolean;
}

type What = NewChange['what'];

// The Change of the person, from what they were on the Photo to what they are
// now. A person tells one Change at most. A Tag counts before a related link.
// The Change of a person who has a Tag now.
function tagWhat(was: OnPhoto, now: OnPhoto, photo: string): What | null {
  if (was.box === null) return { kind: 'tag', photo, moved: false };
  if (was.box !== now.box) return { kind: 'tag', photo, moved: true };
  return !was.first && now.first ? { kind: 'portrait', photo } : null;
}

function whatOf(was: OnPhoto, now: OnPhoto, photo: string): What | null {
  if (now.box !== null) return tagWhat(was, now, photo);
  if (was.box !== null) return { kind: 'untag', photo };
  if (now.related && !was.related) return { kind: 'relate', photo };
  if (was.related && !now.related) return { kind: 'unrelate', photo };
  return null;
}

export function photoLinks(db: Database, changed: (c: NewChange) => void) {
  const linksOf = db.prepare<
    {
      id: number;
      crop_top: number | null;
      crop_left: number | null;
      crop_width: number | null;
      crop_height: number | null;
    },
    [number, number]
  >(
    `SELECT id, crop_top, crop_left, crop_width, crop_height FROM media_links
     WHERE media_id = ? AND scope_type = 'person' AND scope_id = ?
     ORDER BY id`
  );
  const firstOf = db.prepare<{ id: number }, [number]>(
    `SELECT id FROM media_links WHERE scope_type = 'person' AND scope_id = ?
     ORDER BY sort_order, id LIMIT 1`
  );
  // After the other photos of the person, in its own OBJE.
  const next = db.prepare<{ sort: number; object: number }, [number]>(
    `SELECT COALESCE(MAX(sort_order) + 1, 0) AS sort,
       COALESCE(MAX(object_order) + 1, 0) AS object
     FROM media_links WHERE scope_type = 'person' AND scope_id = ?`
  );
  const marks = LINK_FIELDS.map(() => '?').join(', ');
  const insert = db.prepare<null, Values>(
    `INSERT INTO media_links (media_id, scope_type, scope_id,
       ${LINK_FIELDS.join(', ')}) VALUES (?, 'person', ?, ${marks})`
  );
  const update = db.prepare<null, Values>(
    `UPDATE media_links SET ${LINK_FIELDS.map((k) => `${k} = ?`).join(', ')}
     WHERE id = ?`
  );
  const move = db.prepare<null, [number, number, number, number, number]>(
    `UPDATE media_links
     SET crop_left = ?, crop_top = ?, crop_width = ?, crop_height = ?
     WHERE id = ?`
  );
  const toFront = db.prepare<null, [number, number]>(
    `UPDATE media_links SET sort_order = ranked.n
     FROM (
       SELECT id,
         ROW_NUMBER() OVER (ORDER BY id = ?1 DESC, sort_order, id) - 1 AS n
       FROM media_links WHERE scope_type = 'person' AND scope_id = ?2
     ) AS ranked
     WHERE media_links.id = ranked.id`
  );
  const removeAll = db.prepare<null, [number, number]>(
    `DELETE FROM media_links
     WHERE media_id = ? AND scope_type = 'person' AND scope_id = ?`
  );
  const removeOne = db.prepare<null, [number]>(
    'DELETE FROM media_links WHERE id = ?'
  );

  function values(f: LinkFields) {
    return LINK_FIELDS.map((k) => f[k]);
  }

  function onPhoto(photoId: number, personId: number): OnPhoto {
    const links = linksOf.all(photoId, personId);
    const tag = links.find((l) => l.crop_top !== null);
    const box =
      tag === undefined
        ? null
        : [tag.crop_left, tag.crop_top, tag.crop_width, tag.crop_height].join();
    return {
      box,
      related: links.some((l) => l.crop_top === null),
      first: tag !== undefined && firstOf.get(personId)?.id === tag.id
    };
  }

  function writes(photoId: number, personId: number): LinkWrites {
    return {
      add(box) {
        const { sort, object } = next.get(personId)!;
        insert.run(
          photoId,
          personId,
          box?.top ?? null,
          box?.left ?? null,
          box?.width ?? null,
          box?.height ?? null,
          object,
          sort
        );
      },
      setBox(linkId, { left, top, width, height }) {
        move.run(left, top, width, height, linkId);
      },
      toFront(linkId) {
        toFront.run(linkId, personId);
      },
      unlinkAll() {
        removeAll.run(photoId, personId);
      },
      link(fields) {
        insert.run(photoId, personId, ...values(fields));
      },
      relink(linkId, fields) {
        update.run(...values(fields), linkId);
      },
      unlink(linkId) {
        removeOne.run(linkId);
      }
    };
  }

  return {
    // Runs `write` on the links of the person on the Photo. Then it tells the
    // Change that the difference means, if there is one. `photo.name` is the
    // name of the Photo for the Change.
    change(
      photo: { id: number; name: string },
      personId: number,
      write: (links: LinkWrites) => void
    ) {
      const was = onPhoto(photo.id, personId);
      write(writes(photo.id, personId));
      const what = whatOf(was, onPhoto(photo.id, personId), photo.name);
      if (what !== null) changed({ on: { personId, photoId: photo.id }, what });
    }
  };
}

export type PhotoLinks = ReturnType<typeof photoLinks>;
