// The Facts of a sync. It pairs the Facts of a twin there and here, and writes
// the Facts from there. It copies the fields of a Fact as they are stored, so a
// date of another calendar or a span stays the same.

import type { Database } from 'bun:sqlite';

import type { NewChange } from '@/server/changes/changes';
import { touchRecord } from '@/server/common/database/records';
import { BIRTH_TAGS, createChildOrder } from '@/server/persons/child-order';
import { factWords, onceOnly } from '@/shared/facts';

import type { Twins } from './match';
import { FACT_FIELDS, readTree } from './read';
import type { FactData, TreeData } from './read';

export interface Owner {
  scope: 'person' | 'family';
  id: number;
  // The person of the Change. For a family, this is a spouse.
  personId: number;
}

export function sameFact(a: FactData, b: FactData) {
  return FACT_FIELDS.every((k) => a[k] === b[k]);
}

export function wordsOf(f: FactData) {
  return factWords({
    date: f.date_text,
    type: f.type,
    place: f.place,
    address: f.address,
    value: f.value
  });
}

const TESTS: Array<(a: FactData, b: FactData) => boolean> = [
  sameFact,
  (a, b) => a.date_text !== null && a.date_text === b.date_text,
  (a, b) => a.place !== null && a.place === b.place
];

// Pairs the Facts of one tag, and leaves the rest in `t` and `h`.
function pairTag(t: FactData[], h: FactData[], tag: string) {
  const pairs: Array<[FactData, FactData]> = [];
  for (const test of TESTS) {
    for (const a of [...t]) {
      const b = h.find((x) => test(a, x));
      if (b === undefined) continue;
      pairs.push([a, b]);
      t.splice(t.indexOf(a), 1);
      h.splice(h.indexOf(b), 1);
    }
  }
  if (t.length === 1 && h.length === 1) pairs.push([t.pop()!, h.pop()!]);
  if (onceOnly(tag)) {
    while (t.length > 0 && h.length > 0) pairs.push([t.shift()!, h.shift()!]);
  }
  return pairs;
}

// Pairs the Facts of one owner by tag. A pair has the same fields, else the same
// date, else the same place. The one Fact left of a tag on each side is also a
// pair, and so are the Facts left of a kind that a person has only once. The
// result also gives the Facts there with no pair here, and the reverse.
export function pairFacts(there: FactData[], here: FactData[]) {
  const pairs: Array<[FactData, FactData]> = [];
  const added: FactData[] = [];
  const removed: FactData[] = [];
  for (const tag of new Set([...there, ...here].map((f) => f.tag))) {
    const t = there.filter((f) => f.tag === tag);
    const h = here.filter((f) => f.tag === tag);
    pairs.push(...pairTag(t, h, tag));
    added.push(...t);
    removed.push(...h);
  }
  return { pairs, added, removed };
}

function recordOf(owner: Owner) {
  return {
    table:
      owner.scope === 'person' ? ('persons' as const) : ('families' as const),
    id: owner.id
  };
}

// Writes a Fact as it is there. Each write is a Change on the person of the
// owner, and sets the CHAN of the owner to now.
export function factWriter(db: Database, changed: (c: NewChange) => void) {
  const childOrder = createChildOrder(db);
  const lastOrder = db.prepare<{ last: number | null }, [string, number]>(
    'SELECT MAX(sort_order) AS last FROM facts WHERE scope_type = ? AND scope_id = ?'
  );
  const marks = FACT_FIELDS.map(() => '?').join(', ');
  const insert = db.prepare<{ id: number }, Array<string | number | null>>(
    `INSERT INTO facts (scope_type, scope_id, tag, ${FACT_FIELDS.join(', ')},
       sort_order) VALUES (?, ?, ?, ${marks}, ?) RETURNING id`
  );
  const update = db.prepare<null, Array<string | number | null>>(
    `UPDATE facts SET ${FACT_FIELDS.map((k) => `${k} = ?`).join(', ')}
     WHERE id = ?`
  );
  const dropAddress = db.prepare<null, [number]>(
    "DELETE FROM addresses WHERE owner_type = 'fact' AND owner_id = ?"
  );
  const insertAddress = db.prepare<null, [number, string]>(
    "INSERT INTO addresses (owner_type, owner_id, text) VALUES ('fact', ?, ?)"
  );
  // Notes on a place belong to the recorded place.
  const dropPlaceNotes = db.prepare<null, [number]>(
    "DELETE FROM notes WHERE owner_type = 'place' AND owner_id = ?"
  );

  function values(f: FactData) {
    return FACT_FIELDS.map((k) => f[k]);
  }

  // A new birth or baptism date can move the person among their siblings.
  function reorder(owner: Owner, tag: string) {
    if (owner.scope === 'person' && BIRTH_TAGS.includes(tag)) {
      childOrder.placeEverywhere(owner.id);
    }
  }

  return {
    // It adds no Change when `quiet` is true. The Change of a new person or
    // family tells it.
    add(owner: Owner, f: FactData, quiet = false) {
      const order = (lastOrder.get(owner.scope, owner.id)?.last ?? -1) + 1;
      const { id } = insert.get(
        owner.scope,
        owner.id,
        f.tag,
        ...values(f),
        order
      )!;
      if (f.address !== null) insertAddress.run(id, f.address);
      touchRecord(db, recordOf(owner));
      reorder(owner, f.tag);
      if (quiet) return;
      changed({
        on: { personId: owner.personId },
        what: {
          kind: 'fact',
          did: 'add',
          tag: f.tag,
          was: null,
          now: wordsOf(f)
        }
      });
    },

    edit(owner: Owner, was: FactData, now: FactData) {
      update.run(...values(now), was.id);
      if (now.place !== was.place) dropPlaceNotes.run(was.id);
      if (now.address !== was.address) {
        dropAddress.run(was.id);
        if (now.address !== null) insertAddress.run(was.id, now.address);
      }
      touchRecord(db, recordOf(owner));
      if (now.date_text !== was.date_text) reorder(owner, was.tag);
      changed({
        on: { personId: owner.personId },
        what: {
          kind: 'fact',
          did: 'edit',
          tag: was.tag,
          was: wordsOf(was),
          now: wordsOf(now)
        }
      });
    }
  };
}

// The id here of each Fact there of a twin person or a twin family. Only a
// Fact that is the same in both counts. It reads the Facts here again, because
// a step before it can change them.
export function factTwins(run: {
  db: Database;
  there: TreeData;
  twins: Twins;
}) {
  const now = readTree(run.db);
  const facts = new Map<number, number>();
  function pair(there: FactData[] | undefined, here: FactData[] | undefined) {
    for (const [t, h] of pairFacts(there ?? [], here ?? []).pairs) {
      if (sameFact(t, h)) facts.set(t.id, h.id);
    }
  }
  for (const [t, h] of run.twins.persons) {
    pair(run.there.persons.get(t)?.facts, now.persons.get(h)?.facts);
  }
  for (const [t, h] of run.twins.families) {
    pair(run.there.families.get(t)?.facts, now.families.get(h)?.facts);
  }
  return facts;
}
