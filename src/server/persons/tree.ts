// The family tree of a dataset as the chart draws it. It has every person with
// their years and portrait, and every family with its children.
// datasets/person-details.ts gives the panel data of one person.

import type { Database } from 'bun:sqlite';

import type { FamilyRow, PersonRow } from '@/shared/types';

// The year of a written date ("ABT 1757", "12 MAR 1820").
export function yearOf(date: string | null) {
  if (date === null) return null;
  const m = /(?<year>\d{4})/u.exec(date);
  return m === null ? null : parseInt(m.groups!.year!, 10);
}

type PersonDbRow = Omit<
  PersonRow,
  'birth_year' | 'death_year' | 'died' | 'crop'
> & {
  died: number;
  crop_top: number | null;
  crop_left: number | null;
  crop_width: number | null;
  crop_height: number | null;
};

// A crop has all four sides or none.
function cropOf(r: PersonDbRow) {
  const { crop_top: top, crop_left: left } = r;
  const { crop_width: width, crop_height: height } = r;
  return top !== null && left !== null && width !== null && height !== null
    ? { top, left, width, height }
    : null;
}

export function createTree(db: Database) {
  // The first name of each person, and their portrait, sorted by surname and
  // then given name. The portrait is the first linked Photo. The import puts
  // the primary Photo first, and a choice of portrait also puts it first. The
  // query crops it to the Box of their Tag on it (ADR-0020). A Photo of a
  // related person, with no Box, is a portrait only when no one else has a Tag
  // on it (ADR-0046). So a group photo of their funeral is not their portrait.
  const listPersons = db.prepare<PersonDbRow, []>(`
    SELECT
      p.id,
      n.given,
      n.surname,
      p.sex,
      (SELECT date_text FROM facts WHERE scope_type='person' AND scope_id=p.id AND tag='BIRT' LIMIT 1) AS birth_date,
      (SELECT date_text FROM facts WHERE scope_type='person' AND scope_id=p.id AND tag='DEAT' LIMIT 1) AS death_date,
      EXISTS (SELECT 1 FROM facts WHERE scope_type='person' AND scope_id=p.id AND tag IN ('DEAT','BURI','CREM')) AS died,
      m.file_path AS photo_path,
      cr.crop_top,
      cr.crop_left,
      cr.crop_width,
      cr.crop_height
    FROM persons p
    LEFT JOIN names n ON n.person_id = p.id AND n.sort_order = 0
    LEFT JOIN media_links ml ON ml.id = (
      SELECT ml2.id FROM media_links ml2
      JOIN media m2 ON m2.id = ml2.media_id
      WHERE ml2.scope_type='person' AND ml2.scope_id=p.id
        AND (ml2.crop_top IS NOT NULL OR NOT EXISTS (
          SELECT 1 FROM media_links t
          WHERE t.media_id = ml2.media_id AND t.scope_type = 'person'
            AND t.crop_top IS NOT NULL AND t.scope_id <> p.id
        ))
      ORDER BY ml2.sort_order ASC, ml2.id ASC
      LIMIT 1
    )
    LEFT JOIN media m ON m.id = ml.media_id
    LEFT JOIN media_links cr ON cr.media_id = ml.media_id
      AND cr.scope_type = 'person' AND cr.scope_id = p.id
      AND cr.crop_top IS NOT NULL
    ORDER BY n.surname COLLATE NOCASE, n.given COLLATE NOCASE
  `);
  const listFamilies = db.prepare<Omit<FamilyRow, 'child_ids'>, []>(
    'SELECT id, husband_id, wife_id FROM families'
  );
  const listFamilyChildren = db.prepare<
    { family_id: number; person_id: number },
    []
  >(
    'SELECT family_id, person_id FROM family_children ORDER BY family_id, sort_order'
  );
  const listUids = db.prepare<{ id: number; uid: string }, []>(
    'SELECT id, uid FROM persons WHERE uid IS NOT NULL'
  );

  return {
    persons() {
      return listPersons.all().map((r) => ({
        id: r.id,
        given: r.given,
        surname: r.surname,
        sex: r.sex,
        birth_year: yearOf(r.birth_date),
        death_year: yearOf(r.death_date),
        birth_date: r.birth_date,
        death_date: r.death_date,
        died: r.died === 1,
        photo_path: r.photo_path,
        crop: cropOf(r)
      }));
    },

    // The same person has the same UID in every dataset from one export.
    uids() {
      return new Map(listUids.all().map((r) => [r.id, r.uid]));
    },

    // Each family with its children, in the GEDCOM order.
    families() {
      const childrenByFamily = new Map<number, number[]>();
      for (const k of listFamilyChildren.all()) {
        const children = childrenByFamily.get(k.family_id) ?? [];
        children.push(k.person_id);
        childrenByFamily.set(k.family_id, children);
      }
      return listFamilies.all().map((f) => ({
        id: f.id,
        husband_id: f.husband_id,
        wife_id: f.wife_id,
        child_ids: childrenByFamily.get(f.id) ?? []
      }));
    }
  };
}
