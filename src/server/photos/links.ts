// The links of people on Photos, and the Change that each write of them means.
// The Tags by hand and a sync from another dataset write through this module.
// So both tell the same Changes for the same difference.
//
// A link with a Box is a Tag (ADR-0020). A link without a Box is a related
// person (ADR-0046). The portrait of a person is their first link. A choice
// of portrait gives the Tag the place 0, and so does a sync. So a Tag that gets
// the place 0 makes a new portrait.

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

// These functions write the links of one person on one Photo.
export interface LinkWrites {
  // Adds a link after the other Photos of the person, in its own OBJE. With
  // null, the link has no Box.
  add: (box: Box | null) => void;
  setBox: (linkId: number, box: Box) => void;
  // Puts the link first among the links of the person. The others keep their
  // order.
  toFront: (linkId: number) => void;
  // Removes each link of the person on the Photo.
  unlinkAll: () => void;
  // A sync gives each field of a link to these three functions.
  link: (fields: LinkFields) => void;
  relink: (linkId: number, fields: LinkFields) => void;
  unlink: (linkId: number) => void;
}

// This tells what a person is on one Photo. `box` is the Box of their Tag as
// text, or null with no Tag. `first` tells that their Tag has the place 0.
// The place of the link itself decides it, not the other links of the person.
// A sync writes one Photo at a time, so the other links can still change.
interface OnPhoto {
  box: string | null;
  related: boolean;
  first: boolean;
}

type What = NewChange['what'];

// This gives the Change of a person who has a Tag now.
function tagWhat(was: OnPhoto, now: OnPhoto, photo: string): What | null {
  if (was.box === null) return { kind: 'tag', photo, moved: false };
  if (was.box !== now.box) return { kind: 'tag', photo, moved: true };
  return !was.first && now.first ? { kind: 'portrait', photo } : null;
}

// This gives the Changes of the person, from what they were on the Photo to
// what they are now. A Tag counts before a related link. A removed Tag tells
// one removal. When the person stays as a new related person, it also tells
// the relate.
function whatOf(was: OnPhoto, now: OnPhoto, photo: string): What[] {
  if (now.box !== null) {
    const what = tagWhat(was, now, photo);
    return what === null ? [] : [what];
  }
  if (was.box !== null) {
    const untag: What = { kind: 'untag', photo };
    return now.related && !was.related
      ? [untag, { kind: 'relate', photo }]
      : [untag];
  }
  if (now.related && !was.related) return [{ kind: 'relate', photo }];
  if (was.related && !now.related) return [{ kind: 'unrelate', photo }];
  return [];
}

export function photoLinks(db: Database, changed: (c: NewChange) => void) {
  const linksOf = db.prepare<
    {
      id: number;
      sort_order: number | null;
      crop_top: number | null;
      crop_left: number | null;
      crop_width: number | null;
      crop_height: number | null;
    },
    [number, number]
  >(
    `SELECT id, sort_order, crop_top, crop_left, crop_width, crop_height
     FROM media_links
     WHERE media_id = ? AND scope_type = 'person' AND scope_id = ?
     ORDER BY id`
  );
  // A new link goes after the other Photos of the person, in its own OBJE.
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
      first: tag?.sort_order === 0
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
      const now = onPhoto(photo.id, personId);
      for (const what of whatOf(was, now, photo.name)) {
        changed({ on: { personId, photoId: photo.id }, what });
      }
    }
  };
}

export type PhotoLinks = ReturnType<typeof photoLinks>;
