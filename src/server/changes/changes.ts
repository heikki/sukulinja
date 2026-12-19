// Each Change has its target (common/on.ts), or the Photo of a Tag with its person.
// Only the app keeps them, and no export writes them. A person can clear all of
// them at once. A Change of the same kind as the newest one, on the same
// target, replaces it (combine.ts).

import type { Database } from 'bun:sqlite';

import { ON_COLUMNS, openOn } from '@/server/common/on';
import type { OnRow, OnSources } from '@/server/common/on';
import { trusted } from '@/shared/trusted';
import type {
  Change,
  ChangeOn,
  ChangeVia,
  ChangeWhat,
  OnTarget
} from '@/shared/types';

import { addWithOrigin, replaces } from './combine';
import { viaNow } from './via';

interface ChangeRow extends OnRow {
  id: number;
  at: string;
  what: string;
  who: string | null;
  media_id: number | null;
  via: ChangeVia | null;
}

type ChangeTarget =
  OnTarget | { personId: number; photoId: number } | { photoId: number };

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
  const newestOnPhoto = db.prepare<ChangeRow, [number]>(
    'SELECT * FROM changes WHERE media_id = ? ORDER BY id DESC LIMIT 1'
  );
  const after = db.prepare<{ what: string }, [number]>(
    'SELECT what FROM changes WHERE id > ?'
  );
  const rewriteWhat = db.prepare<null, [string, number]>(
    'UPDATE changes SET what = ? WHERE id = ?'
  );
  const removeAll = db.prepare('DELETE FROM changes');
  const nameOf = db.prepare<{ full_text: string }, [number]>(
    'SELECT full_text FROM names WHERE person_id = ? ORDER BY sort_order LIMIT 1'
  );
  const photoExists = db.prepare<{ id: number }, [number]>(
    'SELECT id FROM media WHERE id = ?'
  );

  // The columns that a new Change on the target fills. These are the on.ts
  // columns, which are null when the person or Citation is gone. They also
  // include the Photo of a Tag or of a Change on the Photo alone. The Photo is
  // null when it is gone.
  function columnsOf(target: ChangeTarget | null) {
    if (target === null) return { on: null, mediaId: null };
    if (!('photoId' in target)) {
      return { on: ons.columnsOf(target), mediaId: null };
    }
    if (!('personId' in target)) {
      const photo = photoExists.get(target.photoId);
      return { on: null, mediaId: photo?.id ?? null };
    }
    const on = ons.columnsOf({ personId: target.personId });
    const photo = on === null ? null : photoExists.get(target.photoId);
    return { on, mediaId: photo?.id ?? null };
  }

  // The target is the Photo while the Photo exists. With no person, the
  // target is the Photo alone. Else on.ts describes the target.
  async function onOf(row: ChangeRow): Promise<ChangeOn | null> {
    const on = await ons.describe(row);
    if (on === null && row.media_id !== null) {
      return { kind: 'photo', personId: null, photoId: row.media_id };
    }
    if (on?.kind !== 'person' || row.media_id === null) return on;
    return { kind: 'photo', personId: on.personId, photoId: row.media_id };
  }

  // The name that the person has now, or null for no person.
  function whoOf(personId: number | null) {
    return personId === null ? null : (nameOf.get(personId)?.full_text ?? null);
  }

  // True when only adds of Photos came after the Change. "Add photos…" adds
  // all its Photos first, then gives them the Origin.
  function onlyAddsAfter(id: number) {
    return after.all(id).every((r) => {
      const what = trusted<ChangeWhat>(JSON.parse(r.what));
      return what.kind === 'photo' && what.did === 'add';
    });
  }

  // The first Origin of a new Photo goes into the add of the Photo. The add
  // must be in the newest run of adds, with the same via. The add keeps its
  // place and its time. The result is true when the Change went into the add.
  function intoAdd(what: ChangeWhat, mediaId: number | null) {
    if (mediaId === null) return false;
    const last = newestOnPhoto.get(mediaId);
    if (last === null) return false;
    if (last.via !== viaNow()) return false;
    const add = addWithOrigin(trusted<ChangeWhat>(JSON.parse(last.what)), what);
    if (add === null || !onlyAddsAfter(last.id)) return false;
    rewriteWhat.run(JSON.stringify(add), last.id);
    return true;
  }

  async function changeOf(row: ChangeRow): Promise<Change> {
    return {
      id: row.id,
      at: row.at,
      what: trusted<ChangeWhat>(JSON.parse(row.what)),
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

    // When its person or Citation is not in the dataset, the Change has no
    // target, unless it is on a Photo. When its Photo is not in the dataset, the
    // target is its person. A Change that combines with the newest Change, on
    // the same target, replaces it. A Photo alone is a target too. The first Origin of a new Photo can go into
    // its add (intoAdd).
    add(change: NewChange) {
      const { on, mediaId } = columnsOf(change.on);
      if (on === null && intoAdd(change.what, mediaId)) return;
      const who = whoOf(on?.person_id ?? null);
      const at = new Date().toISOString();
      const via = viaNow();
      const onValues = ON_COLUMNS.map((c) => on?.[c] ?? null);
      const last = newest.get();
      if (
        last !== null &&
        (on !== null || mediaId !== null) &&
        sameOn(last, onValues, mediaId) &&
        replaces(trusted<ChangeWhat>(JSON.parse(last.what)), change.what)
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

    // Their actions stay done.
    clear() {
      removeAll.run();
    }
  };
}

function sameOn(row: ChangeRow, on: Binding[], mediaId: number | null) {
  return (
    ON_COLUMNS.every((c, i) => row[c] === on[i]) && row.media_id === mediaId
  );
}

export type Changes = ReturnType<typeof openChanges>;
