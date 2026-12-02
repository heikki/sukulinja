// The target of a row that the app keeps next to the tree, such as a Reminder
// or a Change. The target is a person, a Citation of a person, or an Image of a
// Volume. A table of such rows has ON_COLUMNS. This module checks the target of
// a new row, fills those columns, and describes them.

import type { Database } from 'bun:sqlite';

import { referenceName } from '@/common/books';
import type { CitationRow, On, OnTarget } from '@/common/types';

// The target columns of a row, in this order. A row on a person fills
// person_id. A row on a Citation fills person_id and citation_id. A row on an
// Image fills the other four, and also person_id when it is about a person.
export const ON_COLUMNS = [
  'person_id',
  'citation_id',
  'volume_id',
  'volume',
  'image',
  'file_id'
] as const;

export interface OnRow {
  person_id: number | null;
  citation_id: number | null;
  volume_id: string | null;
  volume: string | null;
  image: number | null;
  file_id: string | null;
}

export interface OnSources {
  // One Citation of a person, with its person, or null.
  citationOf: (
    id: number
  ) => { personId: number; citation: CitationRow } | null;
  // True when a Re-scan replaced the file of the Image.
  replaced: (at: {
    volumeId: string;
    image: number;
    fileId: string;
  }) => Promise<boolean>;
}

const NOTHING: OnRow = {
  person_id: null,
  citation_id: null,
  volume_id: null,
  volume: null,
  image: null,
  file_id: null
};

export function openOn(db: Database, sources: OnSources) {
  const personExists = db.prepare<{ id: number }, [number]>(
    'SELECT id FROM persons WHERE id = ?'
  );

  return {
    // The columns that a new row on the target fills. The result is null when
    // its person or Citation is not in the dataset. It is never null for an
    // Image.
    columnsOf(target: OnTarget): OnRow | null {
      if ('volumeId' in target) {
        const { volumeId, volume, image, fileId, personId } = target;
        if (personId !== undefined && personExists.get(personId) === null) {
          return null;
        }
        return {
          ...NOTHING,
          person_id: personId ?? null,
          volume_id: volumeId,
          volume,
          image,
          file_id: fileId
        };
      }
      if ('citationId' in target) {
        const cited = sources.citationOf(target.citationId);
        if (cited === null) return null;
        return {
          ...NOTHING,
          person_id: cited.personId,
          citation_id: target.citationId
        };
      }
      if (personExists.get(target.personId) === null) return null;
      return { ...NOTHING, person_id: target.personId };
    },

    // Describes the target of a row. The result is null for no target. When the
    // Citation is gone, the target is its person.
    async describe(row: OnRow): Promise<On | null> {
      const { volume_id: volumeId, volume, image, file_id: fileId } = row;
      if (volumeId !== null) {
        const at = { volumeId, image: image!, fileId: fileId! };
        const stale = await sources.replaced(at);
        const personId = row.person_id;
        return { kind: 'image', volume: volume!, ...at, stale, personId };
      }
      const personId = row.person_id;
      if (personId === null) return null;
      const cited =
        row.citation_id === null ? null : sources.citationOf(row.citation_id);
      if (cited === null) return { kind: 'person', personId };
      const { citation } = cited;
      return {
        kind: 'citation',
        personId,
        citationId: citation.id,
        source: citation.source,
        reference: referenceName(citation)
      };
    }
  };
}

export type Ons = ReturnType<typeof openOn>;
