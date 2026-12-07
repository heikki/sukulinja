// The Photos of a dataset, each with its linked people and the Box of their Tag
// (ADR-0020), its Origin (ADR-0044), and its title and description
// (ADR-0045). It gives the Photos of a person, or
// all Photos. It leaves out files that are not pictures, and the links of a
// family or an event.

import type { Database } from 'bun:sqlite';

import type { Box, PhotoPerson, PhotoRow } from '@/shared/types';

interface LinkRow {
  media_id: number;
  person_id: number;
  crop_top: number | null;
  crop_left: number | null;
  crop_width: number | null;
  crop_height: number | null;
}

function boxOf(r: LinkRow): Box | null {
  const { crop_top: top, crop_left: left } = r;
  const { crop_width: width, crop_height: height } = r;
  return top !== null && left !== null && width !== null && height !== null
    ? { left, top, width, height }
    : null;
}

interface MediaRow {
  id: number;
  path: string;
  origin: string | null;
  title: string | null;
  description: string | null;
}

// The title of the source of the Origin. A source with no title is no Origin,
// because the person names an Origin by its title.
const ORIGIN = `(SELECT NULLIF(s.title, '') FROM sources s
  WHERE s.id = m.source_id) AS origin`;

const PHOTO = `m.id, m.file_path AS path, ${ORIGIN}, m.title, m.description`;

// One row for each person, in the order of the first link, with the Box of
// their Tag.
function peopleOf(links: LinkRow[]): PhotoPerson[] {
  const people = new Map<number, PhotoPerson>();
  for (const link of links) {
    const box = boxOf(link);
    const had = people.get(link.person_id);
    if (had === undefined || (had.box === null && box !== null)) {
      people.set(link.person_id, { personId: link.person_id, box });
    }
  }
  return [...people.values()];
}

export function createPhotos(db: Database) {
  const ofPerson = db.prepare<MediaRow, [number]>(
    `SELECT ${PHOTO}
     FROM media_links ml JOIN media m ON m.id = ml.media_id
     WHERE ml.scope_type = 'person' AND ml.scope_id = ?
       AND m.format LIKE 'image/%'
     GROUP BY m.id
     ORDER BY MIN(ml.sort_order), MIN(ml.id)`
  );
  const ofId = db.prepare<MediaRow, [number]>(
    `SELECT ${PHOTO} FROM media m
     WHERE m.id = ? AND m.format LIKE 'image/%'`
  );
  const linksOf = db.prepare<LinkRow, [number]>(
    `SELECT media_id, scope_id AS person_id, crop_top, crop_left,
       crop_width, crop_height
     FROM media_links
     WHERE media_id = ? AND scope_type = 'person'
     ORDER BY id`
  );
  const allMedia = db.prepare<MediaRow, []>(
    `SELECT ${PHOTO} FROM media m
     WHERE m.format LIKE 'image/%'
     ORDER BY m.id`
  );
  const allLinks = db.prepare<LinkRow, []>(
    `SELECT media_id, scope_id AS person_id, crop_top, crop_left,
       crop_width, crop_height
     FROM media_links
     WHERE scope_type = 'person'
     ORDER BY id`
  );

  const origins = db.prepare<{ origin: string | null }, []>(
    `SELECT DISTINCT ${ORIGIN}
     FROM media m WHERE m.source_id IS NOT NULL`
  );

  function withPeople(m: MediaRow): PhotoRow {
    return { ...m, people: peopleOf(linksOf.all(m.id)) };
  }

  return {
    ofPerson(personId: number): PhotoRow[] {
      return ofPerson.all(personId).map(withPeople);
    },

    // The Photos with no link or Tag come first, then the others, in the import
    // order.
    all(): PhotoRow[] {
      const links = Map.groupBy(allLinks.all(), (l) => l.media_id);
      const photos = allMedia
        .all()
        .map((m) => ({ ...m, people: peopleOf(links.get(m.id) ?? []) }));
      return [
        ...photos.filter((p) => p.people.length === 0),
        ...photos.filter((p) => p.people.length > 0)
      ];
    },

    // The titles of the sources that some Photo came from, in alphabetic order.
    origins(): string[] {
      return origins
        .all()
        .flatMap((r) => (r.origin === null ? [] : [r.origin]))
        .toSorted((a, b) => a.localeCompare(b, 'fi'));
    },

    // The result is null when it does not exist or is not a picture.
    photo(id: number): PhotoRow | null {
      const m = ofId.get(id);
      return m === null ? null : withPeople(m);
    }
  };
}

export type Photos = ReturnType<typeof createPhotos>;
