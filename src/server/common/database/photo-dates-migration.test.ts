// Tests schema 23 (ADR-0047). The step of the migration is frozen, so the
// test gives it the old media table alone.

import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';

import { MIGRATIONS } from './migrations';

test('gives no Photo a date or a place, and keeps the import order', () => {
  const db = new Database(':memory:');
  db.run('CREATE TABLE media (id INTEGER PRIMARY KEY, file_path TEXT)');
  db.run("INSERT INTO media (id, file_path) VALUES (5, 'b.jpg'), (2, 'a.jpg')");
  MIGRATIONS.find((m) => m.to === 23)!.up(db);
  expect(
    db
      .query('SELECT id, date_text, place, timeline FROM media ORDER BY id')
      .all()
  ).toEqual([
    { id: 2, date_text: null, place: null, timeline: 0 },
    { id: 5, date_text: null, place: null, timeline: 1 }
  ]);
});
