// The rows of the Photos and of the links of people on them. The Photo files,
// the Tags and a sync from another dataset write through these functions. The
// add and the delete of a Photo write their Change here. The callers write the
// Change of a link, because only they know what the change means.

import type { Database } from 'bun:sqlite';

import type { NewChange } from '@/server/changes/changes';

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

// The fields of a link of a person on a Photo, other than its Photo and its
// person.
export const LINK_FIELDS = [
  'crop_top',
  'crop_left',
  'crop_width',
  'crop_height',
  'object_order',
  'title',
  'sort_order'
] as const;

export type LinkFields = Record<
  (typeof LINK_FIELDS)[number],
  string | number | null
>;

export interface PhotoMedia {
  file_path: string;
  format: string | null;
  original_path: string | null;
}

type Values = Array<string | number | null>;

export function photoRecords(db: Database, changed: (c: NewChange) => void) {
  const insert = db.prepare<{ id: number }, Values>(
    `INSERT INTO media (file_path, format, original_path) VALUES (?, ?, ?)
     RETURNING id`
  );
  const removeLinkNotes = db.prepare<null, [number]>(
    `DELETE FROM notes WHERE owner_type = 'media_link' AND owner_id IN
       (SELECT id FROM media_links WHERE media_id = ?)`
  );
  // Its links go with it (ON DELETE CASCADE). Its Changes stay on their person
  // (ON DELETE SET NULL).
  const remove = db.prepare<null, [number]>('DELETE FROM media WHERE id = ?');
  const marks = LINK_FIELDS.map(() => '?').join(', ');
  const insertLink = db.prepare<null, Values>(
    `INSERT INTO media_links (media_id, scope_type, scope_id,
       ${LINK_FIELDS.join(', ')}) VALUES (?, 'person', ?, ${marks})`
  );
  const updateLink = db.prepare<null, Values>(
    `UPDATE media_links SET ${LINK_FIELDS.map((k) => `${k} = ?`).join(', ')}
     WHERE id = ?`
  );
  const personLinks = `SELECT id FROM media_links
     WHERE media_id = ? AND scope_type = 'person' AND scope_id = ?`;
  const removePersonNotes = db.prepare<null, [number, number]>(
    `DELETE FROM notes WHERE owner_type = 'media_link' AND owner_id IN
       (${personLinks})`
  );
  const removePerson = db.prepare<null, [number, number]>(
    `DELETE FROM media_links WHERE id IN (${personLinks})`
  );
  const removeOneNotes = db.prepare<null, [number]>(
    "DELETE FROM notes WHERE owner_type = 'media_link' AND owner_id = ?"
  );
  const removeOne = db.prepare<null, [number]>(
    'DELETE FROM media_links WHERE id = ?'
  );
  function values(f: LinkFields) {
    return LINK_FIELDS.map((k) => f[k]);
  }

  return {
    // The result is the id of the new Photo.
    add(m: PhotoMedia): number {
      const { id } = insert.get(m.file_path, m.format, m.original_path)!;
      changed({
        on: null,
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
      removeLinkNotes.run(id);
      remove.run(id);
      changed({
        on: null,
        what: { kind: 'photo', did: 'delete', photo: photoName(m), people }
      });
    },
    link(photoId: number, personId: number, fields: LinkFields) {
      insertLink.run(photoId, personId, ...values(fields));
    },
    relink(linkId: number, fields: LinkFields) {
      updateLink.run(...values(fields), linkId);
    },
    // Removes one link, with its notes.
    unlink(linkId: number) {
      removeOneNotes.run(linkId);
      removeOne.run(linkId);
    },
    // Removes each link of the person on the Photo, with their notes.
    unlinkPerson(photoId: number, personId: number) {
      removePersonNotes.run(photoId, personId);
      removePerson.run(photoId, personId);
    }
  };
}

export type PhotoRecords = ReturnType<typeof photoRecords>;
