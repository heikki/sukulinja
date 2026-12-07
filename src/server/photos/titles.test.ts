import { expect, test } from 'bun:test';

import type { NewChange } from '@/server/changes/changes';
import { openDb } from '@/server/common/database/db';

import { createPhotos } from './photos';
import { openTitles } from './titles';

function dataset() {
  const db = openDb(':memory:');
  db.run(`INSERT INTO media (id, file_path, format, original_path) VALUES
    (10, 'a.jpg', 'image/jpeg', 'Sauna.jpg'),
    (11, 'b.pdf', 'application/pdf', 'Kirje.pdf')`);
  const changes: NewChange[] = [];
  const photos = createPhotos(db);
  const titles = openTitles(db, photos, (c) => {
    changes.push(c);
  });
  return { photos, titles, changes };
}

test('gives a Photo a title and a description, with a Change for each', () => {
  const { photos, titles, changes } = dataset();
  const set = titles.describe(10, {
    title: 'Rantasauna',
    description: 'Mummola, kesä 1950'
  });
  expect(set).toMatchObject({
    id: 10,
    title: 'Rantasauna',
    description: 'Mummola, kesä 1950'
  });
  expect(photos.photo(10)!.title).toBe('Rantasauna');
  expect(changes).toEqual([
    {
      on: { photoId: 10 },
      what: {
        kind: 'photo',
        did: 'title',
        photo: 'Sauna.jpg',
        was: null,
        now: 'Rantasauna'
      }
    },
    {
      on: { photoId: 10 },
      what: {
        kind: 'photo',
        did: 'description',
        photo: 'Sauna.jpg',
        was: null,
        now: 'Mummola, kesä 1950'
      }
    }
  ]);
});

test('writes a Change only for the text that changed', () => {
  const { titles, changes } = dataset();
  titles.describe(10, { title: 'Sauna', description: 'Kesä' });
  changes.length = 0;
  titles.describe(10, { title: 'Sauna', description: null });
  expect(changes.map((c) => c.what)).toEqual([
    {
      kind: 'photo',
      did: 'description',
      photo: 'Sauna.jpg',
      was: 'Kesä',
      now: null
    }
  ]);
});

test('refuses a missing Photo, and a file that is not a picture', () => {
  const { titles, changes } = dataset();
  for (const id of [99, 11]) {
    expect(titles.describe(id, { title: 'X', description: null })).toEqual({
      refused: 'That photo no longer exists.',
      missing: true
    });
  }
  expect(changes).toEqual([]);
});
