// Removes a person from a family as a child or as a parent. The person stays in
// the tree. membership.ts decides the result for the family. The module refuses
// an unlink that would cut the tree in two (tree-cut.ts). The unlink writes a
// Change on the person and sets the CHAN of the family to now.

import type { Database } from 'bun:sqlite';

import { unlinkCuts } from '@/common/tree-cut';

import type { NewChange } from '../changes/changes';
import { touchRecord } from '../datasets/records';
import { createTree } from '../tree';
import { leaveFamily } from './membership';
import { plainName } from './names';

export type UnlinkAnswer = { id: number } | { rejected: string } | null;

export function createUnlink(
  db: Database,
  changed: (change: NewChange) => void
) {
  const tree = createTree(db);
  const nameOf = db.prepare<{ full_text: string }, [number]>(
    'SELECT full_text FROM names WHERE person_id = ? ORDER BY sort_order LIMIT 1'
  );
  function nameIn(id: number | null) {
    if (id === null) return [];
    const row = nameOf.get(id);
    return row === null ? [] : [plainName(row.full_text)];
  }

  return {
    // Removes the person from the family and gives their id. The result is null
    // when they are not in it.
    unlink(personId: number, familyId: number): UnlinkAnswer {
      const families = tree.families();
      const family = families.find((f) => f.id === familyId);
      if (family === undefined) return null;
      const asParent =
        family.husband_id === personId || family.wife_id === personId;
      if (!asParent && !family.child_ids.includes(personId)) return null;
      if (unlinkCuts(families, personId, familyId)) {
        return { rejected: 'That would cut someone off from the tree.' };
      }
      const others = asParent
        ? [family.husband_id, family.wife_id].filter((id) => id !== personId)
        : [family.husband_id, family.wife_id];
      const of = others.flatMap(nameIn).join(' and ');
      db.transaction(() => {
        leaveFamily(db, personId, family);
        touchRecord(db, { table: 'persons', id: personId });
        changed({
          on: { personId },
          what: {
            kind: 'person',
            did: 'unlink',
            relation: asParent ? 'spouse' : 'child',
            of
          }
        });
      })();
      return { id: personId };
    }
  };
}

export type Unlink = ReturnType<typeof createUnlink>;
