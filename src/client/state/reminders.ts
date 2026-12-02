import { signal } from '@lit-labs/signals';

import type { DatasetApi } from '@/client/dataset-api';
import type { Reminder, ReminderChange, ReminderTarget } from '@/common/types';

import { Latest } from './latest';
import type { Readable } from './selected';

// The possible targets of a new Reminder, each as the form names it: the
// Selected person, and the Image of the Scan viewer. A Reminder on nothing has
// neither.
export interface ReminderPlaces {
  person: { personId: number; header: string } | null;
  image: {
    at: { volumeId: string; volume: string; image: number; fileId: string };
    header: string;
  } | null;
}

// The target of a new Reminder. It is the Image, and also about the person.
// With no Image, it is the person. With neither, it is nothing.
export function targetOf({
  person,
  image
}: ReminderPlaces): ReminderTarget | null {
  if (image === null) {
    return person === null ? null : { personId: person.personId };
  }
  return person === null
    ? image.at
    : { ...image.at, personId: person.personId };
}

// The Reminders of the dataset. The state asks for them at the first show. It
// keeps them in step with the writes, changes and deletes here. Each change
// throws ApiError for a refusal.
export interface Reminders {
  // Every Reminder, open or done, newest first. It is null until they come.
  all: Readable<Reminder[] | null | 'failed'>;
  // Asks for them, unless they came or a request runs.
  load: () => void;
  // Asks for them again after an earlier request, because an applied Proposal
  // can write them.
  reload: () => void;
  remind: (text: string, on: ReminderTarget | null) => Promise<Reminder>;
  change: (id: number, change: ReminderChange) => Promise<void>;
  remove: (id: number) => Promise<void>;
  // The possible targets of a new Reminder in the list. It is null while no new
  // Reminder is open.
  drafting: Readable<ReminderPlaces | null>;
  // Opens a new Reminder on `places`, or closes it with null.
  draft: (places: ReminderPlaces | null) => void;
}

export function openReminders(api: DatasetApi): Reminders {
  const all = signal<Reminder[] | null | 'failed'>(null);
  const drafting = signal<ReminderPlaces | null>(null);
  const req = new Latest();
  let asked = false;

  async function load() {
    asked = true;
    const rows = await req.run(async (s) => await api.reminders(s));
    if (rows === undefined) return;
    if (rows === null) asked = false;
    all.set(rows ?? 'failed');
  }

  // Applies `update` to each Reminder. When the Reminders did not come, the
  // state asks for them again.
  function edit(update: (rows: Reminder[]) => Reminder[]) {
    const rows = all.get();
    if (Array.isArray(rows)) all.set(update(rows));
    else void load();
  }

  return {
    all,
    load() {
      if (!asked) void load();
    },
    reload() {
      if (asked) void load();
    },
    async remind(text, on) {
      const made = await api.remind({ text, on });
      edit((rows) => [made, ...rows]);
      return made;
    },
    async change(id, change) {
      const changed = await api.changeReminder({ id, change });
      edit((rows) => rows.map((r) => (r.id === id ? changed : r)));
    },
    async remove(id) {
      await api.deleteReminder({ id });
      edit((rows) => rows.filter((r) => r.id !== id));
    },
    drafting,
    draft(places) {
      drafting.set(places);
    }
  };
}
