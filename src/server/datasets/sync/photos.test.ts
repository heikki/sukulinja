import { describe, expect, test } from 'bun:test';
import { dirname, join } from 'node:path';

import { SYNC_PARTS } from '@/shared/operations/sync';

import { copyPhotoFiles } from './photos';
import { syncPreview, syncWithFiles } from './sync';
import {
  BASE,
  births,
  changes,
  make,
  open,
  q,
  rootDir,
  run,
  source,
  useTrees
} from './testing';

useTrees();

// Puts a Photo with links of people (by UID) into a dataset. A link with a
// `top` has a Box, so it is a Tag.
function photo(
  slug: string,
  path: string,
  links: Array<{ uid: string; top?: number; order?: number }>
) {
  const db = open(slug);
  const { id } = db
    .query<{ id: number }, [string]>(
      `INSERT INTO media (file_path, format, original_path)
       VALUES (?, 'image/jpeg', 'kesa.jpg') RETURNING id`
    )
    .get(path)!;
  for (const l of links) {
    db.run(
      `INSERT INTO media_links (media_id, scope_type, scope_id, crop_top,
         crop_left, crop_width, crop_height, sort_order)
       SELECT ?, 'person', id, ?, ?, ?, ?, ? FROM persons WHERE uid = ?`,
      [
        id,
        l.top ?? null,
        l.top === undefined ? null : 0,
        l.top === undefined ? null : 10,
        l.top === undefined ? null : 10,
        l.order ?? 0,
        l.uid
      ]
    );
  }
}

function tagsHere() {
  return q<{ path: string; uid: string; top: number | null; order: number }>(
    `SELECT m.file_path AS path, p.uid, l.crop_top AS top, l.sort_order AS "order"
     FROM media_links l JOIN media m ON m.id = l.media_id
     JOIN persons p ON p.id = l.scope_id
     ORDER BY m.file_path, p.uid, l.crop_top`
  );
}

describe('the Photos of a sync', () => {
  test('brings Photos and Tags, and removes the Photos and Tags that are not there', async () => {
    await make('tama', BASE);
    await make('toinen', BASE);
    photo('tama', 'vanha.jpg', [{ uid: 'A', top: 1 }]);
    photo('tama', 'yhteinen.jpg', [
      { uid: 'A', top: 1 },
      { uid: 'B', top: 2 }
    ]);
    photo('toinen', 'yhteinen.jpg', [
      { uid: 'A', top: 5, order: 1 },
      { uid: 'C' }
    ]);
    photo('toinen', 'uusi.jpg', [{ uid: 'E', top: 3 }]);
    const report = run();
    expect(report.photos).toEqual({
      added: 1,
      removed: 1,
      links: 1,
      origins: 0,
      titles: 0
    });
    expect(report.tags).toEqual({ added: 1, changed: 1, removed: 1 });
    expect(tagsHere()).toEqual([
      { path: 'uusi.jpg', uid: 'E', top: 3, order: 0 },
      { path: 'yhteinen.jpg', uid: 'A', top: 5, order: 1 },
      { path: 'yhteinen.jpg', uid: 'C', top: null, order: 0 }
    ]);
    expect(q<{ n: number }>('SELECT COUNT(*) AS n FROM media')).toEqual([
      { n: 2 }
    ]);
    const kinds = changes.map((c) => c.what.kind);
    expect(kinds.filter((k) => k === 'photo')).toHaveLength(2);
    expect(changes.filter((c) => c.what.kind === 'tag')).toMatchObject([
      { what: { moved: true } },
      { what: { moved: false } }
    ]);
    expect(kinds.filter((k) => k === 'untag')).toHaveLength(1);
    expect(
      syncPreview(open('tama'), source(), {
        from: 'Toinen',
        parts: SYNC_PARTS
      })
    ).toMatchObject({
      photos: { added: 0, removed: 0, links: 0 },
      tags: { added: 0, changed: 0, removed: 0 }
    });
  });

  test('removes an extra link, and tells a new portrait', async () => {
    await make('tama', BASE);
    await make('toinen', BASE);
    photo('tama', 'kuva.jpg', [
      { uid: 'A', top: 1, order: 2 },
      { uid: 'A' },
      { uid: 'A' }
    ]);
    photo('toinen', 'kuva.jpg', [{ uid: 'A', top: 1 }, { uid: 'A' }]);
    expect(run(['photos'])).toMatchObject({
      photos: { added: 0, removed: 0, links: 1 },
      tags: { added: 0, changed: 1, removed: 0 }
    });
    expect(changes.map((c) => c.what)).toEqual([
      { kind: 'portrait', photo: 'kesa.jpg' }
    ]);
    expect(tagsHere()).toHaveLength(2);
  });

  test('brings a new related person, and takes away a gone one', async () => {
    await make('tama', BASE);
    await make('toinen', BASE);
    photo('tama', 'kuva.jpg', [{ uid: 'A' }]);
    photo('toinen', 'kuva.jpg', [{ uid: 'B' }]);
    run(['photos']);
    expect(changes.map((c) => c.what)).toEqual([
      { kind: 'relate', photo: 'kesa.jpg' },
      { kind: 'unrelate', photo: 'kesa.jpg' }
    ]);
    expect(tagsHere().map((l) => l.uid)).toEqual(['B']);
  });

  test('tells one removal for a person with a Tag and a link', async () => {
    await make('tama', BASE);
    await make('toinen', BASE);
    photo('tama', 'kuva.jpg', [{ uid: 'A', top: 1 }, { uid: 'A' }]);
    photo('toinen', 'kuva.jpg', []);
    run(['photos']);
    expect(changes.map((c) => c.what.kind)).toEqual(['untag']);
  });

  test('a Tag here that is only a related person there tells the untag and the relate', async () => {
    await make('tama', BASE);
    await make('toinen', BASE);
    photo('tama', 'kuva.jpg', [{ uid: 'A', top: 1 }]);
    photo('toinen', 'kuva.jpg', [{ uid: 'A' }]);
    run(['photos']);
    expect(changes.map((c) => c.what.kind)).toEqual(['untag', 'relate']);
  });

  test('tells the new portrait when two Photos change places', async () => {
    await make('tama', BASE);
    await make('toinen', BASE);
    photo('tama', 'eka.jpg', [{ uid: 'A', top: 1, order: 1 }]);
    photo('tama', 'toka.jpg', [{ uid: 'A', top: 1, order: 0 }]);
    photo('toinen', 'eka.jpg', [{ uid: 'A', top: 1, order: 0 }]);
    photo('toinen', 'toka.jpg', [{ uid: 'A', top: 1, order: 1 }]);
    run(['photos']);
    expect(changes.map((c) => c.what.kind)).toEqual(['portrait']);
  });

  test('a Tag there gives the related person here the Box', async () => {
    await make('tama', BASE);
    await make('toinen', BASE);
    photo('tama', 'kuva.jpg', [{ uid: 'A' }]);
    photo('toinen', 'kuva.jpg', [{ uid: 'A', top: 1 }]);
    expect(run(['photos'])).toMatchObject({
      photos: { links: 0 },
      tags: { added: 1, changed: 0, removed: 0 }
    });
    expect(changes.map((c) => c.what)).toEqual([
      { kind: 'tag', photo: 'kesa.jpg', moved: false }
    ]);
    expect(tagsHere()).toMatchObject([{ uid: 'A', top: 1 }]);
  });

  test('brings only the chosen part', async () => {
    await make('tama', BASE);
    await make(
      'toinen',
      BASE.map((l) => (l === '2 DATE 1750' ? '2 DATE 1751' : l))
    );
    photo('toinen', 'uusi.jpg', [{ uid: 'A', top: 3 }]);
    expect(run(['photos'])).toMatchObject({
      facts: { added: 0, changed: 0, removed: 0 },
      photos: { added: 1, removed: 0 }
    });
    expect(births()).toContainEqual({ given: 'Matti', date: '1750' });
    photo('toinen', 'toinen.jpg', []);
    expect(run(['people'])).toMatchObject({
      facts: { added: 0, changed: 1, removed: 0 },
      photos: { added: 0, removed: 0 }
    });
  });

  test('brings the Origins of the Photos by the titles of their sources', async () => {
    await make('tama', BASE);
    await make('toinen', BASE);
    photo('tama', 'a.jpg', []);
    photo('tama', 'b.jpg', []);
    photo('toinen', 'a.jpg', []);
    photo('toinen', 'b.jpg', []);
    function origin(slug: string, path: string, title: string) {
      const db = open(slug);
      db.run(`INSERT INTO sources (xref, title) VALUES (?, ?)`, [
        `@${title}@`,
        title
      ]);
      db.run(
        `UPDATE media SET source_id = (SELECT id FROM sources WHERE title = ?)
         WHERE file_path = ?`,
        [title, path]
      );
    }
    origin('tama', 'b.jpg', 'Vanha');
    origin('toinen', 'a.jpg', 'Sedän kuvat');
    expect(run(['photos']).photos).toMatchObject({ origins: 2 });
    expect(
      q<{ path: string; origin: string | null }>(
        `SELECT file_path AS path,
           (SELECT title FROM sources WHERE id = source_id) AS origin
         FROM media ORDER BY file_path`
      )
    ).toEqual([
      { path: 'a.jpg', origin: 'Sedän kuvat' },
      { path: 'b.jpg', origin: null }
    ]);
    // The source of the tree stays, also with no Photo.
    expect(q("SELECT title FROM sources WHERE title = 'Vanha'")).toHaveLength(
      1
    );
    expect(changes.map((c) => c.what)).toMatchObject([
      { kind: 'photo', did: 'origin', was: null, now: 'Sedän kuvat' },
      { kind: 'photo', did: 'origin', was: 'Vanha', now: null }
    ]);
  });

  test('brings the title and description of each Photo', async () => {
    await make('tama', BASE);
    await make('toinen', BASE);
    photo('tama', 'a.jpg', []);
    photo('tama', 'b.jpg', []);
    photo('toinen', 'a.jpg', []);
    photo('toinen', 'b.jpg', []);
    open('tama').run(
      "UPDATE media SET title = 'Vanha', description = 'Pois' WHERE file_path = 'b.jpg'"
    );
    open('toinen').run(
      "UPDATE media SET title = 'Sauna', description = 'Kesä' WHERE file_path = 'a.jpg'"
    );
    expect(run(['photos']).photos).toMatchObject({ titles: 2 });
    expect(
      q('SELECT file_path, title, description FROM media ORDER BY file_path')
    ).toEqual([
      { file_path: 'a.jpg', title: 'Sauna', description: 'Kesä' },
      { file_path: 'b.jpg', title: null, description: null }
    ]);
    expect(changes.map((c) => c.what)).toMatchObject([
      { kind: 'photo', did: 'title', was: null, now: 'Sauna' },
      { kind: 'photo', did: 'description', was: null, now: 'Kesä' },
      { kind: 'photo', did: 'title', was: 'Vanha', now: null },
      { kind: 'photo', did: 'description', was: 'Pois', now: null }
    ]);
  });

  test('brings the date and place of each Photo, and the order of the Timeline', async () => {
    await make('tama', BASE);
    await make('toinen', BASE);
    photo('tama', 'a.jpg', []);
    photo('tama', 'b.jpg', []);
    photo('toinen', 'b.jpg', []);
    photo('toinen', 'a.jpg', []);
    open('toinen').run(
      "UPDATE media SET date_text = 'ABT 1937', place = 'Haukivuori' WHERE file_path = 'a.jpg'"
    );
    expect(run(['photos']).photos).toMatchObject({ titles: 1 });
    expect(
      q('SELECT file_path, date_text, place FROM media ORDER BY timeline')
    ).toEqual([
      { file_path: 'b.jpg', date_text: null, place: null },
      { file_path: 'a.jpg', date_text: 'ABT 1937', place: 'Haukivuori' }
    ]);
    expect(changes.map((c) => c.what)).toMatchObject([
      { kind: 'photo', did: 'date', was: null, now: 'ABT 1937' },
      { kind: 'photo', did: 'place', was: null, now: 'Haukivuori' }
    ]);
  });

  test('keeps the links of a person with no twin', async () => {
    await make('tama', BASE);
    await make('toinen', BASE);
    photo('tama', 'yhteinen.jpg', [{ uid: 'A', top: 1 }]);
    photo('toinen', 'yhteinen.jpg', []);
    // Only the Photos come, so Matti stays here and keeps a twin. Remove his
    // UID there, so that he has no twin by UID.
    open('tama').run("UPDATE persons SET uid = 'X' WHERE uid = 'A'");
    open('tama').run(
      "UPDATE names SET given = 'Toinen' WHERE person_id = (SELECT id FROM persons WHERE uid = 'X')"
    );
    photo('tama', 'vanha.jpg', [{ uid: 'X' }]);
    const report = run(['photos']);
    expect(report.tags).toEqual({ added: 0, changed: 0, removed: 0 });
    expect(report.skipped).toEqual(['kesa.jpg: on a person who is not there']);
    expect(tagsHere()).toHaveLength(2);
  });
});

test('copies only the missing files of the Photos', async () => {
  const from = join(rootDir(), 'from');
  const to = join(rootDir(), 'to');
  await Bun.write(join(from, 'uusi.jpg'), 'there');
  await Bun.write(join(from, 'yhteinen.jpg'), 'there');
  await Bun.write(join(to, 'yhteinen.jpg'), 'here');
  const photos = ['uusi.jpg', 'yhteinen.jpg', 'puuttuu.jpg'].map((path) => ({
    id: 1,
    file_path: path,
    format: 'image/jpeg',
    original_path: null,
    origin: null,
    title: null,
    description: null,
    date: null,
    place: null,
    timeline: 0,
    links: []
  }));
  const missing = await copyPhotoFiles(photos, from, to);
  expect(missing.map((p) => p.file_path)).toEqual(['puuttuu.jpg']);
  expect(await Bun.file(join(to, 'uusi.jpg')).text()).toBe('there');
  expect(await Bun.file(join(to, 'yhteinen.jpg')).text()).toBe('here');
  expect(await Bun.file(join(to, 'puuttuu.jpg')).exists()).toBe(false);
});

test('a sync with files backs up, copies the files, and skips a Photo with no file', async () => {
  await make('tama', BASE);
  await make('toinen', BASE);
  photo('toinen', 'uusi.jpg', [{ uid: 'A', top: 1 }]);
  photo('toinen', 'puuttuu.jpg', [{ uid: 'A', top: 1 }]);
  const there = join(rootDir(), 'toinen-media');
  const here = join(rootDir(), 'tama-media');
  await Bun.write(join(there, 'uusi.jpg'), 'there');
  const db = open('tama');
  const report = await syncWithFiles(
    { db, mediaDir: here },
    { ...source(), mediaDir: there },
    { from: 'Toinen', parts: ['photos'] },
    () => undefined
  );
  expect(report.photos.added).toBe(1);
  expect(report.skipped).toEqual(['kesa.jpg: no file']);
  expect(await Bun.file(join(here, 'uusi.jpg')).text()).toBe('there');
  expect(tagsHere().map((t) => t.path)).toEqual(['uusi.jpg']);
  expect(q<{ path: string }>('SELECT file_path AS path FROM media')).toEqual([
    { path: 'uusi.jpg' }
  ]);
  const backups = new Bun.Glob('*.sqlite').scanSync(
    join(dirname(db.filename), 'backups')
  );
  expect([...backups]).toHaveLength(1);
});
