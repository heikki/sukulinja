// The Changes of a dataset: the actions in the app that changed it. Each Change
// has its target (on.ts), or the Photo of a Tag with its person. Only the app
// keeps them, and no export writes them. A person can clear all of them at
// once. A Change of the same kind as the newest one, on the same target,
// replaces it (combine.ts).

import type { Database } from 'bun:sqlite';

import type {
  Change,
  ChangeOn,
  ChangeVia,
  ChangeWhat,
  OnTarget
} from '@/common/types';

import { ON_COLUMNS, openOn } from '../on';
import type { OnRow, OnSources } from '../on';
import { replaces } from './combine';
import { viaNow } from './via';

interface ChangeRow extends OnRow {
  id: number;
  at: string;
  what: string;
  who: string | null;
  media_id: number | null;
  via: ChangeVia | null;
}

// The target of a new Change.
export type ChangeTarget = OnTarget | { personId: number; photoId: number };

// A Change as the app writes it: its action, and its target, if any.
export interface NewChange {
  on: ChangeTarget | null;
  what: ChangeWhat;
}

type Binding = string | number | null;

const COLUMNS = [
  'at',
  'what',
  'who',
  ...ON_COLUMNS,
  'media_id',
  'via'
] as const;

// The id of the newest Change, or 0 for none. It marks the state of the tree at
// that time (ADR-0037).
export function lastChange(db: Database) {
  return (
    db
      .query<{ id: number }, []>(
        'SELECT COALESCE(MAX(id), 0) AS id FROM changes'
      )
      .get()?.id ?? 0
  );
}

export function openChanges(db: Database, sources: OnSources) {
  const ons = openOn(db, sources);
  const all = db.prepare<ChangeRow, []>(
    'SELECT * FROM changes ORDER BY id DESC'
  );
  const insert = db.prepare<null, Binding[]>(
    `INSERT INTO changes (${COLUMNS.join(', ')})
     VALUES (${COLUMNS.map(() => '?').join(', ')})`
  );
  const newest = db.prepare<ChangeRow, []>(
    'SELECT * FROM changes ORDER BY id DESC LIMIT 1'
  );
  const rewrite = db.prepare<null, [string, string, Binding, Binding, number]>(
    'UPDATE changes SET at = ?, what = ?, who = ?, via = ? WHERE id = ?'
  );
  const removeAll = db.prepare('DELETE FROM changes');
  // The first name of a person, in its sorted form.
  const nameOf = db.prepare<{ full_text: string }, [number]>(
    'SELECT full_text FROM names WHERE person_id = ? ORDER BY sort_order LIMIT 1'
  );
  const photoExists = db.prepare<{ id: number }, [number]>(
    'SELECT id FROM media WHERE id = ?'
  );

  // The columns that a new Change on the target fills. These are the on.ts
  // columns, which are null when the person or Citation is gone. They also
  // include the Photo of a Tag, which is null when the Photo is gone.
  function columnsOf(target: ChangeTarget | null) {
    if (target === null) return { on: null, mediaId: null };
    if (!('photoId' in target)) {
      return { on: ons.columnsOf(target), mediaId: null };
    }
    const on = ons.columnsOf({ personId: target.personId });
    const photo = on === null ? null : photoExists.get(target.photoId);
    return { on, mediaId: photo?.id ?? null };
  }

  // The target is the Photo while the Photo and its person exist. Else on.ts
  // describes the target.
  async function onOf(row: ChangeRow): Promise<ChangeOn | null> {
    const on = await ons.describe(row);
    if (on?.kind !== 'person' || row.media_id === null) return on;
    return { kind: 'photo', personId: on.personId, photoId: row.media_id };
  }

  async function changeOf(row: ChangeRow): Promise<Change> {
    return {
      id: row.id,
      at: row.at,
      what: JSON.parse(row.what) as ChangeWhat,
      on: await onOf(row),
      who: row.who,
      via: row.via
    };
  }

  return {
    // Every Change, newest first.
    async list() {
      return await Promise.all(all.all().map(changeOf));
    },

    // Writes a Change, made as viaNow says. When its person or Citation is not
    // in the dataset, the Change has no target. When its Photo is not in the
    // dataset, the target is its person. A Change that combines with the newest
    // Change, on the same target, replaces it.
    add(change: NewChange) {
      const { on, mediaId } = columnsOf(change.on);
      const personId = on?.person_id ?? null;
      const who =
        personId === null ? null : (nameOf.get(personId)?.full_text ?? null);
      const at = new Date().toISOString();
      const via = viaNow();
      const onValues = ON_COLUMNS.map((c) => on?.[c] ?? null);
      const last = newest.get();
      if (
        last !== null &&
        on !== null &&
        sameOn(last, onValues, mediaId) &&
        replaces(JSON.parse(last.what) as ChangeWhat, change.what)
      ) {
        rewrite.run(at, JSON.stringify(change.what), who, via, last.id);
        return;
      }
      const values: Binding[] = [
        at,
        JSON.stringify(change.what),
        who,
        ...onValues,
        mediaId,
        via
      ];
      insert.run(...values);
    },

    // Removes every Change. Their actions stay done.
    clear() {
      removeAll.run();
    }
  };
}

// True when the row has the target of the columns.
function sameOn(row: ChangeRow, on: Binding[], mediaId: number | null) {
  return (
    ON_COLUMNS.every((c, i) => row[c] === on[i]) && row.media_id === mediaId
  );
}

export type Changes = ReturnType<typeof openChanges>;
