import { expect, test } from 'bun:test';

import { memoryDatasetApi } from '@/client/common/data/dataset-api/memory';
import type { Reminder, ReminderOn } from '@/shared/types';

import { openReminders, targetOf } from './reminders';
import type { ReminderPlaces } from './reminders';

function reminder(id: number, on: ReminderOn, done: string | null = null) {
  const row: Reminder = { id, text: `R${id}`, on, created: '', done };
  return row;
}

const IMAGE: ReminderOn = {
  kind: 'image',
  volumeId: '201',
  volume: 'I Aa:201',
  image: 18,
  fileId: '201-f18',
  stale: false,
  personId: null
};

test('Reminders are asked for once, and kept in step with what changes here', async () => {
  const second = reminder(2, { kind: 'person', personId: 3 });
  const api = memoryDatasetApi(
    { reminders: [reminder(1, IMAGE)] },
    {
      answers: {
        remind: async () =>
          await Promise.resolve({ ...second, text: 'Second wife?' }),
        changeReminder: async () =>
          await Promise.resolve(reminder(1, IMAGE, '2026-12-01'))
      }
    }
  );
  const reminders = openReminders(api);
  reminders.load();
  reminders.load();
  await Bun.sleep(0);
  expect(api.calls.map((c) => c.name)).toEqual(['reminders']);

  const made = await reminders.remind(' Second wife? ', { personId: 3 });
  expect(made).toMatchObject({ text: 'Second wife?', on: { personId: 3 } });
  await reminders.change(1, { done: true });
  await reminders.remove(made.id);
  const all = reminders.all.get();
  expect(
    Array.isArray(all) ? all.map((r) => [r.id, r.done !== null]) : all
  ).toEqual([[1, true]]);
  expect(api.calls).toEqual([
    { name: 'reminders', input: undefined },
    {
      name: 'remind',
      input: { text: ' Second wife? ', on: { personId: 3 } }
    },
    { name: 'changeReminder', input: { id: 1, change: { done: true } } },
    { name: 'deleteReminder', input: { id: 2 } }
  ]);
});

test('a failed load is asked for again', async () => {
  const api = memoryDatasetApi({}, { down: true });
  const reminders = openReminders(api);
  reminders.load();
  await Bun.sleep(0);
  expect(reminders.all.get()).toBe('failed');
  reminders.load();
  await Bun.sleep(0);
  expect(api.inputsOf('reminders')).toHaveLength(2);
});

test('a Reminder is drafted on its places, until it stops', () => {
  const reminders = openReminders(memoryDatasetApi({}));
  expect(reminders.drafting.get()).toBe(null);
  const places: ReminderPlaces = {
    person: { personId: 1, header: 'Matti Testinen' },
    image: null
  };
  reminders.draft(places);
  expect(reminders.drafting.get()).toBe(places);
  reminders.draft(null);
  expect(reminders.drafting.get()).toBe(null);
});

test('a new Reminder is on the Photo, the Image about the person, the person, or nothing', () => {
  const at = { volumeId: '201', volume: 'I Aa:201', image: 18, fileId: 'f' };
  const person = { personId: 1, header: 'Matti' };
  const image = { at, header: 'I Aa:201 · Image 18' };
  expect(targetOf({ person, image })).toEqual({ ...at, personId: 1 });
  expect(targetOf({ person: null, image })).toEqual(at);
  expect(targetOf({ person, image: null })).toEqual({ personId: 1 });
  expect(targetOf({ person: null, image: null })).toBeNull();
  const photo = { photoId: 7, header: 'Photo' };
  expect(targetOf({ photo })).toEqual({ photoId: 7 });
});
