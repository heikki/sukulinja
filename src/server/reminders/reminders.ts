// A Reminder is on a person, an Image of a Volume, a Photo, or nothing. A
// Reminder on an Image can also be about a person. Only the app keeps
// Reminders, and no export writes them.

import type { Database } from 'bun:sqlite';

import { ON_COLUMNS, openOn } from '@/server/common/on';
import type { OnRow, OnSources } from '@/server/common/on';
import type {
  On,
  ReminderChange,
  ReminderOn,
  ReminderTarget
} from '@/shared/types';

interface ReminderRow extends Omit<OnRow, 'citation_id'> {
  id: number;
  text: string;
  media_id: number | null;
  created_at: string;
  done_at: string | null;
}

type Columns = Omit<OnRow, 'citation_id'> & { media_id: number | null };

// A Reminder fills the columns of on.ts except the Citation. It also fills the
// Photo.
const COLUMNS: Array<keyof Columns> = [
  ...ON_COLUMNS.filter((c) => c !== 'citation_id'),
  'media_id'
];

type Binding = string | number | null;

const NOTHING: Columns = {
  person_id: null,
  volume_id: null,
  volume: null,
  image: null,
  file_id: null,
  media_id: null
};

const NO_TEXT = 'A Reminder needs some text.';

// The target of a Reminder from its row. It is never a Citation, because a
// Reminder cannot be on one. The result is null for no target.
function reminderOn(on: On | null): ReminderOn | null {
  if (on === null) return null;
  return on.kind === 'citation'
    ? { kind: 'person', personId: on.personId }
    : on;
}

function textOf(text: string) {
  return text.trim();
}

export function createReminders(db: Database, sources: OnSources) {
  const ons = openOn(db, sources);
  const all = db.prepare<ReminderRow, []>(
    'SELECT * FROM reminders ORDER BY created_at DESC, id DESC'
  );
  const byId = db.prepare<ReminderRow, [number]>(
    'SELECT * FROM reminders WHERE id = ?'
  );
  const insert = db.prepare<{ id: number }, Binding[]>(
    `INSERT INTO reminders (text, ${COLUMNS.join(', ')}, created_at)
     VALUES (${['text', ...COLUMNS, 'created_at'].map(() => '?').join(', ')})
     RETURNING id`
  );
  const setText = db.prepare('UPDATE reminders SET text = ? WHERE id = ?');
  const setDone = db.prepare('UPDATE reminders SET done_at = ? WHERE id = ?');
  const deleteRow = db.prepare('DELETE FROM reminders WHERE id = ?');
  const photoOf = db.prepare<{ id: number; title: string | null }, [number]>(
    'SELECT id, title FROM media WHERE id = ?'
  );

  // The columns of the target. The result is null when its person or its Photo
  // is not in the dataset.
  function columnsOf(target: ReminderTarget | null): Columns | null {
    if (target === null) return NOTHING;
    if ('photoId' in target) {
      const photo = photoOf.get(target.photoId);
      return photo === null ? null : { ...NOTHING, media_id: photo.id };
    }
    const on = ons.columnsOf(target);
    return on === null ? null : { ...on, media_id: null };
  }

  // The target of the row. A Photo goes with its Reminders, so a row with a
  // Photo always finds it.
  async function onOf(row: ReminderRow): Promise<ReminderOn | null> {
    if (row.media_id !== null) {
      const photo = photoOf.get(row.media_id)!;
      const { id, title } = photo;
      return { kind: 'photo', personId: null, photoId: id, title };
    }
    return reminderOn(await ons.describe({ ...row, citation_id: null }));
  }

  async function reminderOf(row: ReminderRow) {
    return {
      id: row.id,
      text: row.text,
      on: await onOf(row),
      created: row.created_at,
      done: row.done_at
    };
  }

  return {
    // The newest is first.
    async list() {
      return await Promise.all(all.all().map(reminderOf));
    },

    // Writes a Reminder on the target, or on nothing for null. The result is
    // null when its person or its Photo is not in the dataset.
    async add(text: string, target: ReminderTarget | null) {
      const kept = textOf(text);
      if (kept === '') return { rejected: NO_TEXT };
      const on = columnsOf(target);
      if (on === null) return null;
      const created = new Date().toISOString();
      const values = COLUMNS.map((c) => on[c]);
      const { id } = insert.get(kept, ...values, created)!;
      return await reminderOf(byId.get(id)!);
    },

    // Changes its text, or marks it done or open again. The result is null when
    // the Reminder does not exist.
    async change(id: number, change: ReminderChange) {
      const row = byId.get(id);
      if (row === null) return null;
      const text = change.text === undefined ? null : textOf(change.text);
      if (text === '') return { rejected: NO_TEXT };
      db.transaction(() => {
        if (text !== null) setText.run(text, id);
        if (change.done === true && row.done_at === null) {
          setDone.run(new Date().toISOString(), id);
        }
        if (change.done === false) setDone.run(null, id);
      })();
      return await reminderOf(byId.get(id)!);
    },

    remove(id: number) {
      return deleteRow.run(id).changes > 0;
    }
  };
}
