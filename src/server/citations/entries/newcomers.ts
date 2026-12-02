// Makes the people that an Entry names and that are not in the tree yet
// (ADR-0033). The save makes each one from the name, with the add-relative
// function of the Tree context. Thus each one goes into a family and gets a
// Change.
//
// A new child of a baptism goes into the family of its named parents, or a new
// family when they are not a couple. New parents go in with the child. The
// couple of a marriage becomes a family at the save. This is their family, or a
// new family of the two, and a new spouse goes into it. The Entry must also
// name a person who is in the tree already, so the tree stays one piece.

import type { Database } from 'bun:sqlite';

import type { EntryEvent } from '@/common/entry-events';
import type { InEntry, Newcomer } from '@/common/operations';
import type { Relation, Sex } from '@/common/types';

import type { Relatives } from '../../persons/relatives';

// An error for a refused part of a save. The code throws it inside the
// transaction, which undoes the transaction. The save gives it back as its
// refusal.
export class NewcomerRefused extends Error {}

const PARENTS: Partial<Record<string, Relation>> = {
  FATH: 'father',
  MOTH: 'mother'
};

// The Role of a parent or a spouse gives the sex.
const ROLE_SEX = { FATH: 'M', MOTH: 'F', HUSB: 'M', WIFE: 'F' } as const;

// The name of a new person in the Role. The sex comes from the Role, when the
// Role gives one.
function named(newcomer: Newcomer, role: string | null) {
  const sex = ROLE_SEX[role as keyof typeof ROLE_SEX] as Sex | undefined;
  return sex === undefined ? newcomer.name : { ...newcomer.name, sex };
}

// The reason why the save cannot make the newcomers, or null. Each newcomer
// must have one name, every newcomer must have a name, and each newcomer id
// must be a newcomer. The Entry must also name a person in the tree.
export function newcomersRefusal(
  event: EntryEvent | null,
  people: InEntry[],
  newcomers: Newcomer[]
) {
  const named = people.filter((p) => p.personId < 0).map((p) => p.personId);
  const made = newcomers.map((n) => n.personId);
  const same =
    named.length === made.length &&
    new Set(made).size === made.length &&
    named.every((id) => made.includes(id));
  if (!same) return 'Someone new is named twice, or not at all.';
  if (made.length === 0) return null;
  if (event !== 'CHR' && event !== 'MARR') {
    return 'Only a baptism or a marriage names someone new.';
  }
  if (people.every((p) => p.personId < 0)) return 'Name someone in the tree.';
  return null;
}

interface Placing {
  relatives: Relatives;
  // The family where the two people are a couple, or null.
  coupleOf: (a: number, b: number) => number | null;
  // True for an edit of an Entry, not a new Entry.
  editing: boolean;
}

// The id of the new person. A refusal is thrown.
function added(answer: ReturnType<Relatives['add']>) {
  if (answer === null) throw new NewcomerRefused('No such person.');
  if ('rejected' in answer) throw new NewcomerRefused(answer.rejected);
  return answer.id;
}

// Makes the new child of a baptism in the family of its named parents. This is
// their family when the two in the tree are a couple, or when only one parent
// is named. Otherwise the child goes into a new family of the first parent, and
// the other parent joins it. The result is the id of the child.
function placeChild(
  { relatives, coupleOf }: Placing,
  child: Newcomer,
  parents: InEntry[]
) {
  const [first, second] = parents.filter((p) => p.personId > 0);
  if (first === undefined) {
    throw new NewcomerRefused('Name a parent in the tree, or the child.');
  }
  const couple =
    second === undefined ? null : coupleOf(first.personId, second.personId);
  const alone = parents.length > 1 && couple === null;
  const childId = added(
    relatives.add(first.personId, {
      relation: 'child',
      who: child.name,
      familyId: couple ?? (alone ? 'new' : null)
    })
  );
  if (second !== undefined && couple === null) {
    added(
      relatives.add(childId, {
        relation: PARENTS[second.role!]!,
        who: { personId: second.personId },
        familyId: null
      })
    );
  }
  return childId;
}

// Makes the newcomers of a baptism, the child first. The result maps each
// temporary number to the new id. It runs inside the transaction of the Entry
// and throws NewcomerRefused.
function placeBaptism(
  placing: Placing,
  people: InEntry[],
  newcomers: Newcomer[]
) {
  const ids = new Map<number, number>();
  const newcomer = new Map(newcomers.map((n) => [n.personId, n]));
  const parents = people.filter((p) => PARENTS[p.role ?? ''] !== undefined);
  const child = people.find((p) => p.role === 'CHIL')?.personId ?? null;
  const fresh = child === null ? undefined : newcomer.get(child);
  const childId =
    fresh === undefined ? child : placeChild(placing, fresh, parents);
  if (fresh !== undefined) ids.set(fresh.personId, childId!);

  for (const p of parents.filter((q) => q.personId < 0)) {
    if (childId === null) {
      throw new NewcomerRefused('Name the child to make their parents.');
    }
    const made = added(
      placing.relatives.add(childId, {
        relation: PARENTS[p.role!]!,
        who: named(newcomer.get(p.personId)!, p.role),
        familyId: null
      })
    );
    ids.set(p.personId, made);
  }
  return ids;
}

// Makes the couple of a marriage a family. This is their family if they are
// one, or a new family of the two. A new spouse goes into it. An edit makes a
// family only with a new spouse. It does not make a family of two people in the
// tree (ADR-0037). The result maps each temporary number to the new id.
function placeMarriage(
  { relatives, coupleOf, editing }: Placing,
  people: InEntry[],
  newcomers: Newcomer[]
) {
  const ids = new Map<number, number>();
  const groom = people.find((p) => p.role === 'HUSB');
  const bride = people.find((p) => p.role === 'WIFE');
  if (groom === undefined || bride === undefined) return ids;
  const [known, other] = groom.personId > 0 ? [groom, bride] : [bride, groom];
  if (
    other.personId > 0 &&
    (editing || coupleOf(known.personId, other.personId) !== null)
  ) {
    return ids;
  }
  const fresh = newcomers.find((n) => n.personId === other.personId);
  const made = added(
    relatives.add(known.personId, {
      relation: 'spouse',
      who:
        fresh === undefined
          ? { personId: other.personId }
          : named(fresh, other.role),
      familyId: null
    })
  );
  if (fresh !== undefined) ids.set(fresh.personId, made);
  return ids;
}

// The function of each kind of Entry that makes its people and family.
const PLACING: Partial<
  Record<
    string,
    (p: Placing, people: InEntry[], n: Newcomer[]) => Map<number, number>
  >
> = { CHR: placeBaptism, MARR: placeMarriage };

export function entryNewcomers(db: Database, relatives: Relatives) {
  const couple = db.prepare<{ id: number }, [number, number]>(
    `SELECT id FROM families
     WHERE (husband_id = ?1 AND wife_id = ?2) OR (husband_id = ?2 AND wife_id = ?1)
     ORDER BY id LIMIT 1`
  );
  function coupleOf(a: number, b: number) {
    return couple.get(a, b)?.id ?? null;
  }

  return {
    // Makes the newcomers of an Entry of the Event. It also makes the couple of
    // a marriage a family, but not in an edit (`placeMarriage`). The result
    // gives the people with their new ids. It runs inside the transaction of
    // the Entry and throws NewcomerRefused.
    make(
      event: EntryEvent | null,
      people: InEntry[],
      newcomers: Newcomer[],
      editing = false
    ): InEntry[] {
      const place = PLACING[event ?? ''];
      const placing = { relatives, coupleOf, editing };
      const ids =
        place?.(placing, people, newcomers) ?? new Map<number, number>();
      return people.map((p) => ({
        ...p,
        personId: ids.get(p.personId) ?? p.personId
      }));
    }
  };
}
