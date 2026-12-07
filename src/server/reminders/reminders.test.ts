import { expect, test } from 'bun:test';

import { openDb } from '@/server/common/database/db';

import { createReminders } from './reminders';

// One Photo with a title, and one Photo with none.
function dataset() {
  const db = openDb(':memory:');
  db.run(`INSERT INTO media (id, file_path, original_path, format, title) VALUES
    (10, 'a1b2.jpg', '/kuvat/Talo.jpg', 'image/jpeg', NULL),
    (11, 'c3d4.jpg', NULL, 'image/jpeg', 'Kesä 1952')`);
  const reminders = createReminders(db, {
    citationOf: () => null,
    replaced: async () => await Promise.resolve(false)
  });
  return { db, reminders };
}

test('a Reminder on a Photo gives its title, or null for none', async () => {
  const { reminders } = dataset();
  expect(await reminders.add('Kuka?', { photoId: 10 })).toMatchObject({
    on: { kind: 'photo', personId: null, photoId: 10, title: null }
  });
  expect(await reminders.add('Missä?', { photoId: 11 })).toMatchObject({
    on: { kind: 'photo', photoId: 11, title: 'Kesä 1952' }
  });
});

test('a Reminder on a gone Photo is refused, and the delete of a Photo deletes its Reminders', async () => {
  const { db, reminders } = dataset();
  expect(await reminders.add('Kuka?', { photoId: 99 })).toBeNull();
  await reminders.add('Kuka?', { photoId: 10 });
  await reminders.add('Missä?', { photoId: 11 });
  db.run('DELETE FROM media WHERE id = 10');
  expect((await reminders.list()).map((r) => r.text)).toEqual(['Missä?']);
});
