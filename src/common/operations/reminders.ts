// The operations on the Reminders of a dataset: list them, write one, change
// one or delete one.

import type { Reminder, ReminderChange, ReminderTarget } from '@/common/types';

import { answers, asksNothing } from './operation';
import { fieldsOf, isId, isName } from './read';
import type { Fields } from './read';

function imageOf(on: Fields) {
  const { volumeId, volume, image, fileId } = on;
  if (!isName(volumeId) || typeof volume !== 'string') return null;
  if (!isId(image) || !isName(fileId)) return null;
  return { volumeId, volume, image, fileId };
}

// Reads `{ volumeId, volume, image, fileId }`, also with `personId` for a
// person, or `{ personId }`. Any other value gives undefined.
function targetOf(value: unknown): ReminderTarget | undefined {
  const on = fieldsOf(value);
  if (on === null) return undefined;
  const { personId } = on;
  if ('volumeId' in on) {
    const image = imageOf(on);
    if (image === null) return undefined;
    if (personId === undefined) return image;
    return isId(personId) ? { ...image, personId } : undefined;
  }
  return isId(personId) ? { personId } : undefined;
}

function changeOf(value: unknown): ReminderChange | null {
  const fields = fieldsOf(value);
  if (fields === null) return null;
  const { text, done } = fields;
  const change: ReminderChange = {};
  if (text !== undefined) {
    if (typeof text !== 'string') return null;
    change.text = text;
  }
  if (done !== undefined) {
    if (typeof done !== 'boolean') return null;
    change.done = done;
  }
  return change;
}

export const REMINDER_OPERATIONS = {
  // Every Reminder, open or done, newest first.
  reminders: asksNothing<Reminder[]>('Reminders'),

  // Writes a Reminder on the target. With `on` null, the Reminder has no
  // target. The answer is the stored Reminder.
  remind: answers<{ text: string; on: ReminderTarget | null }, Reminder>(
    'Saving the Reminder',
    '{ text, on }',
    ({ text, on }) => {
      const target = on === null ? null : targetOf(on);
      return typeof text === 'string' && target !== undefined
        ? { text, on: target }
        : null;
    }
  ),

  // Changes the text of a Reminder, or marks it done or open again. The answer
  // is the stored Reminder.
  changeReminder: answers<{ id: number; change: ReminderChange }, Reminder>(
    'Saving the Reminder',
    '{ id, change: { text?, done? } }',
    ({ id, change }) => {
      const read = changeOf(change);
      return isId(id) && read !== null ? { id, change: read } : null;
    }
  ),

  deleteReminder: answers<{ id: number }, undefined>(
    'Deleting the Reminder',
    '{ id }',
    ({ id }) => (isId(id) ? { id } : null)
  )
};
