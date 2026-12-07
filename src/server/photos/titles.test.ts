import { describe, expect, test } from 'bun:test';

import type { NewChange } from '@/server/changes/changes';
import { openDb } from '@/server/common/database/db';

import { createPhotos } from './photos';
import { openTimeline } from './timeline';
import { openTitles } from './titles';

function dataset() {
  const db = openDb(':memory:');
  db.run(`INSERT INTO media (id, file_path, format, original_path) VALUES
    (10, 'a.jpg', 'image/jpeg', 'Sauna.jpg'),
    (11, 'b.pdf', 'application/pdf', 'Kirje.pdf')`);
  const changes: NewChange[] = [];
  const photos = createPhotos(db);
  const titles = openTitles(db, photos, openTimeline(db), (c) => {
    changes.push(c);
  });
  return { photos, titles, changes };
}

test('gives a Photo a title and a description, with a Change for each', () => {
  const { photos, titles, changes } = dataset();
  const set = titles.describe(10, {
    title: 'Rantasauna',
    description: 'Mummola, kesä 1950',
    date: null,
    place: null
  });
  expect(set).toMatchObject({
    id: 10,
    title: 'Rantasauna',
    description: 'Mummola, kesä 1950',
    date: null,
    place: null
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
  titles.describe(10, {
    title: 'Sauna',
    description: 'Kesä',
    date: null,
    place: null
  });
  changes.length = 0;
  titles.describe(10, {
    title: 'Sauna',
    description: null,
    date: null,
    place: null
  });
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
    expect(
      titles.describe(id, {
        title: 'X',
        description: null,
        date: null,
        place: null
      })
    ).toEqual({
      refused: 'That photo no longer exists.',
      missing: true
    });
  }
  expect(changes).toEqual([]);
});

describe('the date and the place', () => {
  // Three Photos on the Timeline: 20 from 1950, 21 with no date, 22 from 1960.
  function timed() {
    const db = openDb(':memory:');
    db.run(`INSERT INTO media (id, file_path, format, date_text, timeline)
      VALUES (20, 'a.jpg', 'image/jpeg', '1950', 0),
        (21, 'b.jpg', 'image/jpeg', NULL, 1),
        (22, 'c.jpg', 'image/jpeg', '1960', 2)`);
    const changes: NewChange[] = [];
    const photos = createPhotos(db);
    const timeline = openTimeline(db);
    const titles = openTitles(db, photos, timeline, (c) => {
      changes.push(c);
    });
    function order() {
      return photos.all().map((p) => p.id);
    }
    return { titles, timeline, changes, order };
  }
  const NO_TEXTS = { title: null, description: null, place: null };

  test('reads a typed date, and keeps the place', () => {
    const { titles, changes } = timed();
    const photo = titles.edit(21, {
      ...NO_TEXTS,
      date: 'n. 1955',
      place: 'Haukivuori'
    });
    expect(photo).toMatchObject({ date: 'ABT 1955', place: 'Haukivuori' });
    expect(changes.map((c) => c.what)).toEqual([
      {
        kind: 'photo',
        did: 'date',
        photo: 'b.jpg',
        was: null,
        now: 'ABT 1955'
      },
      {
        kind: 'photo',
        did: 'place',
        photo: 'b.jpg',
        was: null,
        now: 'Haukivuori'
      }
    ]);
  });

  test('refuses a date that it cannot read', () => {
    const { titles, changes } = timed();
    expect(titles.edit(21, { ...NO_TEXTS, date: 'kesällä' })).toEqual({
      refused:
        'Write the date like this: 3.3.1761, 3/1761, 1761, n. 1761, ennen 1761, 1761 jälkeen, 1870–1879.',
      missing: false
    });
    expect(changes).toEqual([]);
  });

  test('moves a Photo on the Timeline when its new date needs it', () => {
    const { titles, order } = timed();
    titles.edit(21, { ...NO_TEXTS, date: '1970' });
    expect(order()).toEqual([20, 22, 21]);
    titles.edit(21, { ...NO_TEXTS, date: '' });
    expect(order()).toEqual([20, 22, 21]);
    titles.edit(20, { ...NO_TEXTS, date: '1965' });
    expect(order()).toEqual([22, 20, 21]);
  });

  test('moves a Photo by hand only where its date allows', () => {
    const { timeline, order } = timed();
    expect(timeline.move(21, 20)).toBeNull();
    expect(order()).toEqual([21, 20, 22]);
    expect(timeline.move(22, 20)).toEqual({
      refused: 'The date of the photo does not allow that place.',
      missing: false
    });
    expect(timeline.move(99, null)).toMatchObject({ missing: true });
    expect(order()).toEqual([21, 20, 22]);
  });
});
