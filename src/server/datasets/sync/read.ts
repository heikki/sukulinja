// The people, families and Facts of a dataset, as a sync compares them. A sync
// reads the dataset that it brings changes from, and the dataset that it
// changes.

import type { Database } from 'bun:sqlite';

import { LINK_FIELDS } from '@/server/photos';
import type { LinkFields, PhotoDetails, PhotoMedia } from '@/server/photos';

// The fields of a Fact that a sync compares and copies. The sync does not copy
// the notes, media and Citations of a Fact.
export const FACT_FIELDS = [
  'type',
  'date_text',
  'place',
  'address',
  'age',
  'cause',
  'agency',
  'value',
  'latitude',
  'longitude'
] as const;

export type FactField = (typeof FACT_FIELDS)[number];

export type FactData = { id: number; tag: string } & Record<
  FactField,
  string | null
>;

export interface PersonData {
  id: number;
  uid: string | null;
  given: string | null;
  surname: string | null;
  sex: string | null;
  facts: FactData[];
}

export interface FamilyData {
  id: number;
  uid: string | null;
  husband: number | null;
  wife: number | null;
  children: number[];
  facts: FactData[];
}

export type LinkData = { id: number; person: number } & LinkFields;

// `origin` is the title of the source of its Origin (ADR-0044). `title` and
// `description` are the texts of the Photo (ADR-0045). `date` and `place` are
// its date and place, and `timeline` is its place on the Timeline (ADR-0047).
export interface PhotoData extends PhotoMedia, PhotoDetails {
  id: number;
  origin: string | null;
  links: LinkData[];
  timeline: number;
}

// The Photos (pictures only) with the links of people on them.
export function readPhotos(db: Database): PhotoData[] {
  const photos = db
    .query<Omit<PhotoData, 'links'>, []>(
      `SELECT id, file_path, format, original_path,
         (SELECT NULLIF(title, '') FROM sources WHERE id = media.source_id)
           AS origin,
         title, description, date_text AS date, place, timeline
       FROM media WHERE format LIKE 'image/%' ORDER BY id`
    )
    .all()
    .map((p) => ({ ...p, links: [] as LinkData[] }));
  const byId = new Map(photos.map((p) => [p.id, p]));
  const links = db
    .query<LinkData & { media_id: number }, []>(
      `SELECT id, media_id, scope_id AS person, ${LINK_FIELDS.join(', ')}
       FROM media_links WHERE scope_type = 'person' ORDER BY id`
    )
    .all();
  for (const { media_id: media, ...link } of links) {
    byId.get(media)?.links.push(link);
  }
  return photos;
}

export interface TreeData {
  persons: Map<number, PersonData>;
  families: Map<number, FamilyData>;
}

interface FactRow extends FactData {
  scope_type: 'person' | 'family';
  scope_id: number;
}

export function readTree(db: Database): TreeData {
  const persons = new Map<number, PersonData>();
  const rows = db
    .query<Omit<PersonData, 'facts'>, []>(
      `SELECT p.id, p.uid, n.given, n.surname, p.sex FROM persons p
       LEFT JOIN names n ON n.id = (
         SELECT id FROM names WHERE person_id = p.id
         ORDER BY sort_order, id LIMIT 1
       )
       ORDER BY p.id`
    )
    .all();
  for (const r of rows) persons.set(r.id, { ...r, facts: [] });
  const families = new Map<number, FamilyData>();
  const familyRows = db
    .query<
      {
        id: number;
        uid: string | null;
        husband: number | null;
        wife: number | null;
      },
      []
    >(
      'SELECT id, uid, husband_id AS husband, wife_id AS wife FROM families ORDER BY id'
    )
    .all();
  for (const f of familyRows) {
    families.set(f.id, { ...f, children: [], facts: [] });
  }
  const children = db
    .query<{ family_id: number; person_id: number }, []>(
      'SELECT family_id, person_id FROM family_children ORDER BY family_id, sort_order'
    )
    .all();
  for (const c of children) {
    families.get(c.family_id)?.children.push(c.person_id);
  }
  const facts = db
    .query<FactRow, []>(
      `SELECT id, scope_type, scope_id, tag, ${FACT_FIELDS.join(', ')}
       FROM facts ORDER BY scope_type, scope_id, sort_order, id`
    )
    .all();
  for (const { scope_type: scope, scope_id: owner, ...fact } of facts) {
    const holder =
      scope === 'person' ? persons.get(owner) : families.get(owner);
    holder?.facts.push(fact);
  }
  return { persons, families };
}

// The families where the person is a parent, and the families where the person
// is a child.
export function familiesOf(tree: TreeData) {
  const asParent = new Map<number, number[]>();
  const asChild = new Map<number, number[]>();
  function add(map: Map<number, number[]>, person: number, family: number) {
    const list = map.get(person) ?? [];
    list.push(family);
    map.set(person, list);
  }
  for (const f of tree.families.values()) {
    if (f.husband !== null) add(asParent, f.husband, f.id);
    if (f.wife !== null) add(asParent, f.wife, f.id);
    for (const c of f.children) add(asChild, c, f.id);
  }
  return {
    asParent: (id: number) => asParent.get(id) ?? [],
    asChild: (id: number) => asChild.get(id) ?? []
  };
}
