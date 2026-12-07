import { answered, notFound } from '@/server/common/operations';
import type { Handlers } from '@/server/common/operations';
import type { REMINDER_OPERATIONS } from '@/shared/operations/reminders';

import type { createReminders } from './reminders';

export function reminderOperations(
  reminders: ReturnType<typeof createReminders>
): Handlers<typeof REMINDER_OPERATIONS> {
  return {
    reminders: async () => await reminders.list(),
    remind: async ({ text, on }) =>
      answered(
        await reminders.add(text, on),
        on !== null && 'photoId' in on ? 'photo' : 'person'
      ),
    changeReminder: async ({ id, change }) =>
      answered(await reminders.change(id, change), 'reminder'),
    deleteReminder({ id }) {
      if (!reminders.remove(id)) throw notFound('reminder');
    }
  };
}
