import type { TreeView } from '@/server/assistant/tree-view';
import type { ChangeOn, ReminderOn } from '@/shared/types';

import { readOperation, writeOperation } from './operation';

// The person of the target, unless the person is left out. A Reminder on a
// Photo gives the title of the Photo.
function about(view: TreeView, on: ChangeOn | ReminderOn | null) {
  if (on === null) return null;
  if (on.kind === 'photo' && 'title' in on) {
    return { photo: on.title ?? 'a photo with no title' };
  }
  if (on.kind === 'image') {
    return {
      image: `${on.volume}, image ${on.image}`,
      person: on.personId === null ? null : view.ref(on.personId)
    };
  }
  return { person: on.personId === null ? null : view.ref(on.personId) };
}

export const reminders = readOperation<{ includeDone: boolean }>({
  name: 'reminders',
  description:
    "The Reminders written in the app (things to come back to), newest first: each one's text, whom, which church-book image or which photo it's on (if anything), and whether it's done.",
  input: {
    type: 'object',
    properties: { includeDone: { type: 'boolean' } },
    required: ['includeDone'],
    additionalProperties: false
  },
  label: () => 'Reading Reminders',
  async run(view, { includeDone }) {
    const all = await view.services.reminders.list();
    return all
      .filter((r) => includeDone || r.done === null)
      .map((r) => ({
        text: r.text,
        on: about(view, r.on),
        written: r.created.slice(0, 10),
        done: r.done?.slice(0, 10) ?? null
      }));
  }
});

export const changes = readOperation<{ limit: number }>({
  name: 'changes',
  description:
    'The latest Changes made in the app, newest first: when, what was done (as JSON), and whom it was on. `limit` is how many, at most 200.',
  input: {
    type: 'object',
    properties: { limit: { type: 'integer' } },
    required: ['limit'],
    additionalProperties: false
  },
  label: () => 'Reading the Changes',
  async run(view, { limit }) {
    const all = await view.services.changes.list();
    return all.slice(0, Math.max(1, Math.min(200, limit))).map((c) => {
      const on = about(view, c.on);
      const leftOut =
        on !== null && 'person' in on && typeof on.person === 'string';
      return {
        at: c.at.slice(0, 16),
        what: c.what,
        on,
        who: leftOut ? null : c.who
      };
    });
  }
});

export const remind = writeOperation<{ personId: number; text: string }>({
  name: 'remind',
  description:
    'Proposes a Reminder on a person: something for the user to look into, such as a conclusion only research can settle, written in the language the user writes in.',
  input: {
    type: 'object',
    properties: {
      personId: { type: 'integer' },
      text: { type: 'string' }
    },
    required: ['personId', 'text'],
    additionalProperties: false
  },
  asks(view, { personId, text }) {
    const why = view.unwritable(personId);
    if (why !== null) return { rejected: why };
    return {
      operation: 'remind',
      body: { text, on: { personId } },
      label: `Remind on ${view.nameOf(personId)}: ${text}`
    };
  },
  many: (n) => `${n} Reminders`
});
