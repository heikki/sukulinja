// Deletes a person, imported or added (ADR-0021). Their names, Facts,
// Citations, Tags and notes go with them. Their places in families also go, and
// membership.ts decides the result for each family. Their Reminders also go.
// Their Changes stay with no target, and they name the person. The module
// refuses a delete that would cut the tree in two (tree-cut.ts). The last
// person always stays.

import type { Database } from 'bun:sqlite';

import { deleteCuts } from '@/common/tree-cut';

import type { NewChange } from '../changes/changes';
import { deletePersonHeld } from '../datasets/records';
import { createTree } from '../tree';
import { leaveFamily } from './membership';

export type DeleteAnswer = { id: number } | { rejected: string } | null;

export function createDeletion(
  db: Database,
  changed: (change: NewChange) => void
) {
  const tree = createTree(db);
  const count = db.prepare<{ n: number }, []>(
    'SELECT COUNT(*) AS n FROM persons'
  );
  const exists = db.prepare<{ id: number }, [number]>(
    'SELECT id FROM persons WHERE id = ?'
  );
  const deleteRow = db.prepare('DELETE FROM persons WHERE id = ?');

  // The reason that the person cannot be deleted. The result is null when the
  // delete is possible.
  function refused(personId: number) {
    if (count.get()!.n <= 1) return "The last person can't be deleted.";
    if (deleteCuts(tree.families(), personId)) {
      return 'That would cut someone off from the tree.';
    }
    return null;
  }

  return {
    // Deletes the person and gives their id. The result is null when the person
    // does not exist.
    remove(personId: number): DeleteAnswer {
      if (exists.get(personId) === null) return null;
      const why = refused(personId);
      if (why !== null) return { rejected: why };
      db.transaction(() => {
        // The Change is written while the person exists, so it names them.
        // After the delete, it has no target.
        changed({
          on: { personId },
          what: { kind: 'person', did: 'delete' }
        });
        const theirs = tree
          .families()
          .filter(
            (f) =>
              f.husband_id === personId ||
              f.wife_id === personId ||
              f.child_ids.includes(personId)
          );
        for (const f of theirs) leaveFamily(db, personId, f);
        deletePersonHeld(db, personId);
        deleteRow.run(personId);
      })();
      return { id: personId };
    }
  };
}
