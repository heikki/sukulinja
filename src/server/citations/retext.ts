import type { Database } from 'bun:sqlite';

import type { NewChange } from '@/server/changes/changes';
import { plainText } from '@/server/common/text';
import type { CitationRow } from '@/shared/types';

import type { EntryEdit } from './entries';

interface RetextDeps {
  editEntry: (
    entryId: number,
    edit: EntryEdit
  ) => Promise<object | { rejected: string } | null>;
  ofId: (
    citationId: number
  ) => { personId: number; citation: CitationRow } | null;
  citedText: (c: CitationRow) => string | null;
  changed: (change: NewChange) => void;
}

// Writes the text of the Citation of a person. For a Citation of an Entry, it
// edits the Entry (ADR-0026). Else it writes the text of the Citation, with a
// Change. The result is the new text, or null when no person has such a
// Citation.
export function createRetext(db: Database, deps: RetextDeps) {
  const entryOf = db.prepare<{ entryId: number | null }, [number]>(
    `SELECT entry_id AS entryId FROM citations
      WHERE id = ? AND scope_type = 'person'`
  );
  const put = db.prepare('UPDATE citations SET text = ? WHERE id = ?');

  return async function retext(citationId: number, text: string | null) {
    const row = entryOf.get(citationId);
    if (row === null) return null;
    const now = plainText(text);
    if (row.entryId !== null) {
      const edited = await deps.editEntry(row.entryId, { text });
      if (edited === null || 'rejected' in edited) return edited;
      return { text: now };
    }
    const was = deps.ofId(citationId);
    if (was === null) return null;
    put.run(now, citationId);
    deps.changed({
      on: { personId: was.personId },
      what: { kind: 'retext', cited: deps.citedText(was.citation), text: now }
    });
    return { text: now };
  };
}
