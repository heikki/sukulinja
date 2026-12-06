// The Photos of a sync, and the Tags and other links of people on them. A
// Photo is the same Photo in both datasets when it has the same file, because
// the content of a file gives its name. The sync gives each Photo here the
// links of its twin there, through the twins of the people. A Photo here that
// is not there goes, but its file stays in the media folder. The backup of a
// sync holds only the database, so the file is the way back.

import { copyFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

import { photoName } from '@/server/photos/tags';

import { LINK_FIELDS, readPhotos } from './read';
import type { LinkData, PhotoData } from './read';
import type { Run } from './run';

// Copies the files of the Photos there that the media folder here lacks. Run
// it before the sync, because the sync runs in a transaction and a copy waits.
export async function copyPhotoFiles(
  photos: PhotoData[],
  from: string,
  to: string
) {
  await mkdir(to, { recursive: true });
  for (const p of photos) {
    const target = join(to, p.path);
    // eslint-disable-next-line no-await-in-loop -- one file at a time keeps the disk calm
    if (await Bun.file(target).exists()) continue;
    const source = join(from, p.path);
    // eslint-disable-next-line no-await-in-loop -- as above
    if (await Bun.file(source).exists()) await copyFile(source, target);
  }
}

// A person has one link with a Box and one link without on a Photo, at most.
function keyOf(link: { person: number; crop_top: unknown }) {
  return `${link.person}:${link.crop_top === null ? 'link' : 'tag'}`;
}

function sameLink(a: LinkData, b: LinkData) {
  return LINK_FIELDS.every((k) => a[k] === b[k]);
}

function photoWriter(run: Run) {
  const { db } = run;
  const marks = LINK_FIELDS.map(() => '?').join(', ');
  const insertLink = db.prepare<null, Array<string | number | null>>(
    `INSERT INTO media_links (media_id, scope_type, scope_id,
       ${LINK_FIELDS.join(', ')}) VALUES (?, 'person', ?, ${marks})`
  );
  const updateLink = db.prepare<null, Array<string | number | null>>(
    `UPDATE media_links SET ${LINK_FIELDS.map((k) => `${k} = ?`).join(', ')}
     WHERE id = ?`
  );
  const dropLinkNotes = db.prepare<null, [number]>(
    "DELETE FROM notes WHERE owner_type = 'media_link' AND owner_id = ?"
  );
  const deleteLink = db.prepare<null, [number]>(
    'DELETE FROM media_links WHERE id = ?'
  );
  return {
    add(photoId: number, link: LinkData) {
      insertLink.run(photoId, link.person, ...LINK_FIELDS.map((k) => link[k]));
    },
    edit(id: number, link: LinkData) {
      updateLink.run(...LINK_FIELDS.map((k) => link[k]), id);
    },
    remove(id: number) {
      dropLinkNotes.run(id);
      deleteLink.run(id);
    }
  };
}

// The links of the Photo there, on the twins here. A link of a person with no
// twin is left out.
function linksHere(run: Run, links: LinkData[]) {
  return links.flatMap((l) => {
    const person = run.twins.persons.get(l.person);
    return person === undefined ? [] : [{ ...l, person }];
  });
}

// Only the links of twins count here. A person with no twin keeps their links,
// because the people part of the sync decides about that person.
function syncLinks(
  run: Run,
  photo: { id: number; name: string; links: LinkData[] },
  there: LinkData[]
) {
  const { id: photoId, name, links: here } = photo;
  const { report } = run;
  const write = photoWriter(run);
  const twins = new Set(run.twins.persons.values());
  const current = new Map(
    here.filter((l) => twins.has(l.person)).map((l) => [keyOf(l), l])
  );
  function told(personId: number, kind: 'tag' | 'untag', moved = false) {
    run.changed({
      on: { personId, photoId },
      what:
        kind === 'tag' ? { kind, photo: name, moved } : { kind, photo: name }
    });
  }
  for (const link of there) {
    const had = current.get(keyOf(link));
    current.delete(keyOf(link));
    if (had === undefined) {
      write.add(photoId, link);
      report.tags.added += 1;
      told(link.person, 'tag');
    } else if (!sameLink(had, link)) {
      write.edit(had.id, link);
      report.tags.changed += 1;
      told(link.person, 'tag', true);
    }
  }
  for (const gone of current.values()) {
    write.remove(gone.id);
    report.tags.removed += 1;
    told(gone.person, 'untag');
  }
}

export function syncPhotos(run: Run, there: PhotoData[]) {
  const { db, report } = run;
  const here = new Map(readPhotos(db).map((p) => [p.path, p]));
  for (const p of there) {
    const name = photoName({ original_path: p.original, file_path: p.path });
    let photo = here.get(p.path);
    here.delete(p.path);
    if (photo === undefined) {
      const { id } = db
        .query<{ id: number }, [string, string | null, string | null]>(
          `INSERT INTO media (file_path, format, original_path) VALUES (?, ?, ?)
           RETURNING id`
        )
        .get(p.path, p.format, p.original)!;
      photo = { ...p, id, links: [] };
      report.photos.added += 1;
      run.changed({
        on: null,
        what: { kind: 'photo', did: 'add', photo: name }
      });
    }
    syncLinks(run, { ...photo, name }, linksHere(run, p.links));
  }
  for (const p of here.values()) {
    const name = photoName({ original_path: p.original, file_path: p.path });
    db.run(
      `DELETE FROM notes WHERE owner_type = 'media_link' AND owner_id IN
         (SELECT id FROM media_links WHERE media_id = ?)`,
      [p.id]
    );
    db.run('DELETE FROM media WHERE id = ?', [p.id]);
    report.photos.removed += 1;
    run.changed({
      on: null,
      what: {
        kind: 'photo',
        did: 'delete',
        photo: name,
        people: p.links.length
      }
    });
  }
}
