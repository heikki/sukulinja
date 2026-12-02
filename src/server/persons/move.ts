// Moves a person from one family to another in one step: a child to other
// parents, or a parent to another spouse. So a person can correct a child with
// the wrong parents, and the tree is not cut during the correction. The check
// uses the result (tree-cut.ts). membership.ts handles the old family. The move
// writes a Change on the person and sets the CHAN of both families to now.

import type { Database } from 'bun:sqlite';

import { descendantsOf, membersOf, moveCuts } from '@/common/tree-cut';
import type { MoveTarget } from '@/common/tree-cut';
import type { FamilyRow } from '@/common/types';

import type { NewChange } from '../changes/changes';
import { touchRecord } from '../datasets/records';
import { createTree } from '../tree';
import { joinAsChild, leaveFamily } from './membership';
import { plainName } from './names';
import { createRecords } from './records';

export type MoveAnswer = { id: number } | { rejected: string } | null;

function rejected(words: string) {
  return { rejected: words };
}

// The free place for a parent: the husband place, else the wife place. The
// result is null when both are taken.
function freeSlot(f: FamilyRow) {
  if (f.husband_id === null) return 'husband_id' as const;
  if (f.wife_id === null) return 'wife_id' as const;
  return null;
}

// The reason that the person cannot go into the existing family as a child or
// as a parent. The result is null when they can.
function refusedFamily(
  families: readonly FamilyRow[],
  personId: number,
  to: FamilyRow,
  asParent: boolean
) {
  if (membersOf(to).includes(personId)) {
    return 'They are in that family already.';
  }
  if (asParent) {
    return freeSlot(to) === null
      ? 'That family has two parents already.'
      : null;
  }
  const below = descendantsOf(families, personId);
  const parents = [to.husband_id, to.wife_id];
  return parents.some((id) => id !== null && below.has(id))
    ? "They can't be a child of their own descendant."
    : null;
}

// The reason that the person cannot go into a new family with `otherId`. The
// result is null when they can.
function refusedPerson(
  families: readonly FamilyRow[],
  personId: number,
  otherId: number,
  asParent: boolean
) {
  if (otherId === personId) return "They can't be their own relative.";
  if (asParent) return null;
  return descendantsOf(families, personId).has(otherId)
    ? "They can't be a child of their own descendant."
    : null;
}

export function createMove(db: Database, changed: (change: NewChange) => void) {
  const tree = createTree(db);
  const records = createRecords(db);
  const personOf = db.prepare<{ id: number; sex: string | null }, [number]>(
    'SELECT id, sex FROM persons WHERE id = ?'
  );
  const nameOf = db.prepare<{ full_text: string }, [number]>(
    'SELECT full_text FROM names WHERE person_id = ? ORDER BY sort_order LIMIT 1'
  );

  function namesOf(ids: Array<number | null>) {
    return ids
      .flatMap((id) => {
        const row = id === null ? null : nameOf.get(id);
        return row === null ? [] : [plainName(row.full_text)];
      })
      .join(' and ');
  }

  // The reason for a refusal of the move. The result is null when the move is
  // possible.
  function refused(
    families: readonly FamilyRow[],
    personId: number,
    to: MoveTarget,
    asParent: boolean
  ) {
    if ('personId' in to) {
      if (personOf.get(to.personId) === null) return 'There is no such person.';
      return refusedPerson(families, personId, to.personId, asParent);
    }
    const target = families.find((f) => f.id === to.familyId);
    if (target === undefined) return 'There is no such family.';
    return refusedFamily(families, personId, target, asParent);
  }

  // A new family with `otherId` as a parent, with a woman in the wife place.
  // The person is the other parent, or its child.
  function newFamily(personId: number, otherId: number, asParent: boolean) {
    const otherIsWife = personOf.get(otherId)?.sex === 'F';
    const partner = asParent ? personId : null;
    return otherIsWife
      ? records.family(partner, otherId)
      : records.family(otherId, partner);
  }

  // Puts the person in the target as a child or a parent, and gives the family.
  function join(
    families: readonly FamilyRow[],
    personId: number,
    to: MoveTarget,
    asParent: boolean
  ) {
    if ('personId' in to) {
      const id = newFamily(personId, to.personId, asParent);
      if (!asParent) joinAsChild(db, id, personId);
      return id;
    }
    if (asParent) {
      const slot = freeSlot(families.find((f) => f.id === to.familyId)!)!;
      db.run(`UPDATE families SET ${slot} = ? WHERE id = ?`, [
        personId,
        to.familyId
      ]);
    } else joinAsChild(db, to.familyId, personId);
    return to.familyId;
  }

  return {
    // Moves the person from the family `from` to `to`, with the same role as in
    // `from`. It gives their id. The result is null when they are not in
    // `from`.
    move(personId: number, from: number, to: MoveTarget): MoveAnswer {
      const families = tree.families();
      const old = families.find((f) => f.id === from);
      if (old === undefined || !membersOf(old).includes(personId)) return null;
      const asParent = old.husband_id === personId || old.wife_id === personId;
      const why = refused(families, personId, to, asParent);
      if (why !== null) return rejected(why);
      if (moveCuts(families, personId, from, to)) {
        return rejected('That would cut someone off from the tree.');
      }
      db.transaction(() => {
        leaveFamily(db, personId, old);
        const familyId = join(families, personId, to, asParent);
        const joined = tree.families().find((f) => f.id === familyId)!;
        touchRecord(db, { table: 'families', id: familyId });
        touchRecord(db, { table: 'persons', id: personId });
        const parents = [joined.husband_id, joined.wife_id];
        changed({
          on: { personId },
          what: {
            kind: 'person',
            did: 'move',
            relation: asParent ? 'spouse' : 'child',
            of: namesOf(parents.filter((id) => id !== personId))
          }
        });
      })();
      return { id: personId };
    }
  };
}

export type Move = ReturnType<typeof createMove>;
