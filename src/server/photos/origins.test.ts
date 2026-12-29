import { expect, test } from 'bun:test';

import type { NewChange } from '@/server/changes/changes';
import { openDb } from '@/server/common/database/db';

import { openOrigins } from './origins';
import { createPhotos } from './photos';
import { photoRecords } from './records';

// Three Photos and a source that a person cites, with the title "Kirje".
function dataset() {
  const db = openDb(':memory:');
  db.run(`INSERT INTO persons (id, xref) VALUES (1, '@I1@')`);
  db.run(`INSERT INTO media (id, file_path, format, original_path) VALUES
    (10, 'a.jpg', 'image/jpeg', 'Talo.jpg'),
    (11, 'b.jpg', 'image/jpeg', 'Sauna.jpg'),
    (12, 'c.jpg', 'image/jpeg', NULL)`);
  db.run(`INSERT INTO sources (id, xref, title) VALUES (1, '@S1@', 'Kirje')`);
  db.run(`INSERT INTO citations (scope_type, scope_id, source_id)
    VALUES ('person', 1, 1)`);
  const changes: NewChange[] = [];
  function changed(c: NewChange) {
    changes.push(c);
  }
  const photos = createPhotos(db);
  const origins = openOrigins(db, photos, changed);
  return { db, photos, origins, changes, changed };
}

function sourceTitles(db: ReturnType<typeof openDb>) {
  return db
    .query<{ title: string }, []>('SELECT title FROM sources ORDER BY id')
    .all()
    .map((s) => s.title);
}

test('a new title makes one source for all the Photos', () => {
  const { db, photos, origins, changes } = dataset();
  const set = origins.set([10, 11], 'Sedän kuvat');
  expect(set).toMatchObject([
    { id: 10, origin: 'Sedän kuvat' },
    { id: 11, origin: 'Sedän kuvat' }
  ]);
  expect(sourceTitles(db)).toEqual(['Kirje', 'Sedän kuvat']);
  expect(photos.origins()).toEqual(['Sedän kuvat']);
  expect(photos.photo(12)!.origin).toBeNull();
  expect(changes.map((c) => c.what)).toEqual([
    {
      kind: 'photo',
      did: 'origin',
      photo: 'Talo.jpg',
      was: null,
      now: 'Sedän kuvat'
    },
    {
      kind: 'photo',
      did: 'origin',
      photo: 'Sauna.jpg',
      was: null,
      now: 'Sedän kuvat'
    }
  ]);
});

test('a title of a source that exists uses that source', () => {
  const { db, origins } = dataset();
  origins.set([10], 'Kirje');
  expect(sourceTitles(db)).toEqual(['Kirje']);
  expect(db.query('SELECT source_id FROM media WHERE id = 10').get()).toEqual({
    source_id: 1
  });
});

test('the same Origin again changes nothing', () => {
  const { origins, changes } = dataset();
  origins.set([10], 'Sedän kuvat');
  origins.set([10], 'Sedän kuvat');
  expect(changes).toHaveLength(1);
});

test('a source that the app made goes when no Photo uses it, unless something cites it', () => {
  const { db, photos, origins } = dataset();
  origins.set([10], 'Sedn kuvat');
  origins.set([10], 'Sedän kuvat');
  expect(sourceTitles(db)).toEqual(['Kirje', 'Sedän kuvat']);
  origins.set([11], 'Kirje');
  origins.set([10, 11], null);
  expect(sourceTitles(db)).toEqual(['Kirje']);
  expect(photos.origins()).toEqual([]);
});

test('a deleted Photo takes its unused Origin away', () => {
  const { db, origins, changed } = dataset();
  origins.set([10], 'Sedän kuvat');
  photoRecords(db, changed).remove(
    10,
    { file_path: 'a.jpg', original_path: null },
    0
  );
  expect(sourceTitles(db)).toEqual(['Kirje']);
});

test('a missing Photo changes nothing', () => {
  const { db, origins, changes } = dataset();
  expect(origins.set([10, 99], 'Sedän kuvat')).toEqual({
    refused: 'That photo no longer exists.',
    missing: true
  });
  expect(sourceTitles(db)).toEqual(['Kirje']);
  expect(changes).toEqual([]);
});

test('the Origins are in alphabetic order, and a source with no title is none', () => {
  const { db, photos, origins } = dataset();
  origins.set([10], 'Äidin albumi');
  origins.set([11], 'Sedän kuvat');
  db.run(`INSERT INTO sources (id, xref) VALUES (5, '@S5@')`);
  db.run('UPDATE media SET source_id = 5 WHERE id = 12');
  expect(photos.origins()).toEqual(['Sedän kuvat', 'Äidin albumi']);
  expect(photos.photo(12)!.origin).toBeNull();
});

test('a source of the tree stays when no Photo uses it', () => {
  const { db, origins } = dataset();
  db.run(`INSERT INTO sources (id, xref, title) VALUES (2, '@S2@', 'Albumi')`);
  origins.set([10], 'Albumi');
  origins.set([10], null);
  expect(sourceTitles(db)).toEqual(['Kirje', 'Albumi']);
});

test('a source with the same title as the Origin changes nothing', () => {
  const { db, origins, changes } = dataset();
  db.run(`INSERT INTO sources (id, xref, title) VALUES (2, '@S2@', 'Kirje')`);
  db.run('UPDATE media SET source_id = 2 WHERE id = 10');
  origins.set([10], 'Kirje');
  expect(changes).toEqual([]);
});

test('a title of an import with spaces at its ends is the same Origin', () => {
  const { db, origins } = dataset();
  db.run(`UPDATE sources SET title = 'Kirje ' WHERE id = 1`);
  origins.set([10], 'Kirje');
  origins.set([11], 'Kirje ');
  expect(sourceTitles(db)).toEqual(['Kirje ']);
  // The exact title comes before an older one with spaces.
  db.run(`INSERT INTO sources (id, xref, title) VALUES (5, '@S5@', 'Kirje')`);
  expect(origins.set([12], 'Kirje')).toMatchObject([{ origin: 'Kirje' }]);
});
