import { expect, test } from 'bun:test';

import type { NewChange } from '@/server/changes/changes';
import { openDb } from '@/server/common/database/db';
import { createTree } from '@/server/persons/tree';

import { createPhotos } from './photos';
import { photoName } from './records';
import { openTags } from './tags';

const BOX = { left: 10, top: 20, width: 30, height: 40 };

// Three people, a group photo and a PDF. The import links 1 to the photo with
// no Box. It links 2 with a Box, as their Tag next to the link.
function dataset() {
  const db = openDb(':memory:');
  db.run(
    `INSERT INTO persons (id, xref) VALUES (1, '@I1@'), (2, '@I2@'), (3, '@I3@')`
  );
  db.run(`INSERT INTO media (id, file_path, format, original_path) VALUES
    (10, 'abc.jpg', 'image/jpeg', 'photos/Kes%C3%A4%20talo.jpg'),
    (12, 'letter.pdf', 'application/pdf', 'letter.pdf')`);
  db.run(`INSERT INTO media_links
    (media_id, scope_type, scope_id, sort_order, crop_top, crop_left, crop_width, crop_height)
    VALUES
    (10, 'person', 1, 0, NULL, NULL, NULL, NULL),
    (10, 'person', 2, 0, NULL, NULL, NULL, NULL),
    (10, 'person', 2, 0, 5, 40, 30, 35)`);
  const changes: NewChange[] = [];
  const photos = createPhotos(db);
  const tags = openTags(db, photos, (c) => {
    changes.push(c);
  });
  return { db, photos, tags, changes };
}

test('tags someone in a Photo, and they have it among their Photos', () => {
  const { tags, photos, changes } = dataset();
  const photo = tags.tag(10, 3, BOX);
  expect(photo).toEqual({
    id: 10,
    path: 'abc.jpg',
    people: [
      { personId: 1, box: null },
      {
        personId: 2,
        box: { left: 40, top: 5, width: 30, height: 35 }
      },
      { personId: 3, box: BOX }
    ],
    origin: null,
    title: null,
    description: null,
    date: null,
    place: null
  });
  expect(photos.ofPerson(3).map((p) => p.id)).toEqual([10]);
  expect(changes).toEqual([
    {
      on: { personId: 3, photoId: 10 },
      what: { kind: 'tag', photo: 'Kesä talo.jpg', moved: false }
    }
  ]);
});

test('a Tag gives someone the import linked without a Box their Box', () => {
  const { tags } = dataset();
  const photo = tags.tag(10, 1, BOX);
  expect('refused' in photo ? null : photo.people[0]).toEqual({
    personId: 1,
    box: BOX
  });
});

test('a Tag gives the link of a related person the Box, with no second link', () => {
  const { tags, db } = dataset();
  tags.tag(10, 1, BOX);
  const links = db
    .query<{ n: number }, []>(
      `SELECT COUNT(*) AS n FROM media_links
       WHERE media_id = 10 AND scope_type = 'person' AND scope_id = 1`
    )
    .get();
  expect(links?.n).toBe(1);
});

test('relates someone to a Photo with no Box, and removes them', () => {
  const { tags, photos, changes } = dataset();
  const related = tags.relate(10, 3);
  expect('refused' in related ? null : related.people.at(-1)).toEqual({
    personId: 3,
    box: null
  });
  expect(photos.ofPerson(3).map((p) => p.id)).toEqual([10]);
  const removed = tags.unrelate(10, 3);
  expect('refused' in removed ? null : removed.people).toHaveLength(2);
  expect(photos.ofPerson(3)).toEqual([]);
  expect(changes.map((c) => c.what)).toEqual([
    { kind: 'relate', photo: 'Kesä talo.jpg' },
    { kind: 'unrelate', photo: 'Kesä talo.jpg' }
  ]);
});

test('removes the link that the import made with no Box', () => {
  const { tags, photos } = dataset();
  expect('refused' in tags.unrelate(10, 1)).toBe(false);
  expect(photos.ofPerson(1)).toEqual([]);
});

test('refuses to relate someone on the Photo, or to remove a Tag so', () => {
  const { tags, changes } = dataset();
  expect(tags.relate(10, 1)).toEqual({
    refused: 'already on the photo',
    missing: false
  });
  expect(tags.unrelate(10, 2)).toEqual({
    refused: 'the person has a tag',
    missing: false
  });
  expect(tags.unrelate(10, 3)).toEqual({
    refused: 'link not found',
    missing: true
  });
  expect(tags.relate(12, 3)).toEqual({
    refused: 'photo not found',
    missing: true
  });
  expect(changes).toEqual([]);
});

test("moves a Tag, the app's or the import's", () => {
  const { tags, changes } = dataset();
  tags.tag(10, 3, BOX);
  const moved = { ...BOX, left: 50 };
  const photo = tags.tag(10, 3, moved);
  expect('refused' in photo ? null : photo.people[2]?.box).toEqual(moved);
  expect(changes[1]?.what).toEqual({
    kind: 'tag',
    photo: 'Kesä talo.jpg',
    moved: true
  });
  const edited = tags.tag(10, 2, BOX);
  expect('refused' in edited ? null : edited.people[1]).toEqual({
    personId: 2,
    box: BOX
  });
});

test('a Tag of a related person is a new Tag, and a save of the same Box is no Change', () => {
  const { tags, changes } = dataset();
  tags.tag(10, 1, BOX);
  tags.tag(10, 1, BOX);
  expect(changes.map((c) => c.what)).toEqual([
    { kind: 'tag', photo: 'Kesä talo.jpg', moved: false }
  ]);
});

test("taking back the import's Tag takes them out of the Photo", () => {
  const { tags, photos } = dataset();
  const photo = tags.untag(10, 2);
  expect('refused' in photo ? null : photo.people).toEqual([
    { personId: 1, box: null }
  ]);
  expect(photos.ofPerson(2)).toEqual([]);
});

test('takes back a Tag; the Photo stays, linked to no one if so', () => {
  const { db, tags, photos, changes } = dataset();
  db.run('DELETE FROM media_links');
  tags.tag(10, 3, BOX);
  expect(tags.untag(10, 3)).toEqual({
    id: 10,
    path: 'abc.jpg',
    people: [],
    origin: null,
    title: null,
    description: null,
    date: null,
    place: null
  });
  expect(photos.photo(10)).not.toBeNull();
  expect(changes.at(-1)).toEqual({
    on: { personId: 3, photoId: 10 },
    what: { kind: 'untag', photo: 'Kesä talo.jpg' }
  });
  expect(tags.untag(10, 3)).toEqual({
    refused: 'tag not found',
    missing: true
  });
});

test('refuses what isn’t there, a PDF and a Box with no size', () => {
  const { tags, changes } = dataset();
  expect(tags.tag(99, 3, BOX)).toEqual({
    refused: 'photo not found',
    missing: true
  });
  expect(tags.tag(12, 3, BOX)).toEqual({
    refused: 'photo not found',
    missing: true
  });
  expect(tags.tag(10, 99, BOX)).toEqual({
    refused: 'person not found',
    missing: true
  });
  expect(tags.tag(10, 3, { ...BOX, width: 0 })).toEqual({
    refused: 'expected a box',
    missing: false
  });
  expect(changes).toEqual([]);
});

test("the portrait is cropped to the person's Tag on it", () => {
  const { db, tags } = dataset();
  tags.tag(10, 1, BOX);
  tags.tag(10, 3, BOX);
  const persons = new Map(
    createTree(db)
      .persons()
      .map((p) => [p.id, p])
  );
  const crop = { top: 20, left: 10, width: 30, height: 40 };
  expect(persons.get(1)?.crop).toEqual(crop);
  expect(persons.get(3)).toMatchObject({ photo_path: 'abc.jpg', crop });
  expect(persons.get(2)?.crop).toEqual({
    top: 5,
    left: 40,
    width: 30,
    height: 35
  });
});

test('choosing a Tagged Photo makes it the portrait and first of their Photos', () => {
  const { db, photos, tags, changes } = dataset();
  db.run(`INSERT INTO media (id, file_path, format) VALUES
    (11, 'kesa.jpg', 'image/jpeg')`);
  db.run(`INSERT INTO media_links
    (media_id, scope_type, scope_id, sort_order, object_order)
    VALUES (11, 'person', 1, 0, 0)`);
  db.run('UPDATE media_links SET sort_order = 1 WHERE media_id = 10');
  tags.tag(10, 1, BOX);
  function portrait() {
    return createTree(db)
      .persons()
      .find((p) => p.id === 1);
  }
  expect(portrait()).toMatchObject({ photo_path: 'kesa.jpg', crop: null });
  changes.length = 0;

  expect(tags.choosePortrait(10, 1)).toMatchObject({ id: 10 });
  expect(portrait()).toMatchObject({
    photo_path: 'abc.jpg',
    crop: { top: 20, left: 10, width: 30, height: 40 }
  });
  expect(photos.ofPerson(1).map((p) => p.id)).toEqual([10, 11]);
  expect(changes).toEqual([
    {
      on: { personId: 1, photoId: 10 },
      what: { kind: 'portrait', photo: 'Kesä talo.jpg' }
    }
  ]);
  // The links of another person do not change.
  expect(
    db
      .query<{ sort_order: number }, []>(
        'SELECT sort_order FROM media_links WHERE scope_id = 2 ORDER BY id'
      )
      .all()
  ).toEqual([{ sort_order: 1 }, { sort_order: 1 }]);
});

test("only a Photo they're tagged in can be the portrait", () => {
  const { tags, changes } = dataset();
  expect(tags.choosePortrait(10, 1)).toEqual({
    refused: 'tag not found',
    missing: true
  });
  expect(tags.choosePortrait(99, 2)).toEqual({
    refused: 'photo not found',
    missing: true
  });
  expect(changes).toEqual([]);
});

test('names a Photo by its file', () => {
  expect(photoName({ original_path: null, file_path: 'abc.jpg' })).toBe(
    'abc.jpg'
  );
  expect(
    photoName({
      original_path: 'https://example.org/p/Talo.jpg?x=1',
      file_path: 'abc.jpg'
    })
  ).toBe('Talo.jpg');
});
