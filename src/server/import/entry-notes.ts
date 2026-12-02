// Reads the fields of an Entry back from the NOTEs that the export wrote on
// each of its citations (gedcom/entry-notes.ts, ADR-0033). The module removes
// the read NOTEs from the citation, so its own notes do not include them. After
// the import gathers the citations into Entries, each Entry gets the fields of
// its citations.

import { NO_FIELDS } from '@/common/entry-events';
import type { EntryFields } from '@/common/entry-events';

import { entryNoteOf } from '../gedcom/entry-notes';
import { findChildren } from '../gedcom/parser';
import type { GedNode } from '../gedcom/parser';
import type { LineReader } from './unstored';

export function entryNotesReader({ use }: LineReader) {
  // The Entry fields of each citation, by its id.
  const said = new Map<number, EntryFields>();

  return {
    // Reads the Entry fields from the NOTEs of the citation and removes them.
    // The result is null when there are none.
    read(sour: GedNode): EntryFields | null {
      const fields: EntryFields = { ...NO_FIELDS };
      let any = false;
      for (const note of findChildren(sour, 'NOTE')) {
        const read = note.value === undefined ? null : entryNoteOf(note.value);
        if (read === null) continue;
        fields[read[0]] = read[1];
        any = true;
        use(note);
        sour.children.splice(sour.children.indexOf(note), 1);
      }
      return any ? fields : null;
    },

    // Keeps the fields of the citation stored as `citationId`.
    keep(citationId: number, fields: EntryFields | null) {
      if (fields !== null) said.set(citationId, fields);
    },

    said: () => said
  };
}
