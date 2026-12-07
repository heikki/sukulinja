import { signal } from '@lit-labs/signals';

import type { DatasetApi } from '@/client/common/data/dataset-api';
import { Latest } from '@/client/common/state/store';
import type { Readable } from '@/client/common/state/store';
import type { Reminder, ReminderChange, ReminderTarget } from '@/shared/types';

// The places for a new Reminder: a person, an Image, or both, or a Photo
// alone. A Reminder on nothing has no person and no Image.
export type ReminderPlaces =
  | {
      person: { personId: number; header: string } | null;
      image: {
        at: {
          volumeId: string;
          volume: string;
          image: number;
          fileId: string;
        };
        header: string;
      } | null;
    }
  | { photo: { photoId: number; header: string } };

// It is the Photo, or the Image and also about the person. With no Image, it is
// the person. With neither, it is nothing.
export function targetOf(places: ReminderPlaces): ReminderTarget | null {
  if ('photo' in places) return { photoId: places.photo.photoId };
  const { person, image } = places;
  if (image === null) {
    return person === null ? null : { personId: person.personId };
  }
  return person === null
    ? image.at
    : { ...image.at, personId: person.personId };
}

// The state asks for them at the first show. It keeps them in step with the
// writes, changes and deletes here. Each change throws ApiError for a refusal.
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
  // It is null while no new Reminder is open.
  drafting: Readable<ReminderPlaces | null>;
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

  // When the Reminders did not come, the state asks for them again.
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
