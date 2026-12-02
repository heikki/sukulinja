// The Conversions and Matches of a dataset, written into its citations
// (ADR-0013). A Conversion belongs to a record. Every citation of the record
// holds its Link. A reference with no Record number has its URL as the key
// (record.ts, recordKey). The Annotation of each citation tells what the
// Conversion does to it (annotations.ts).
//
// More than one process can write here at the same time. Each change is one
// transaction, read and written under the write lock of SQLite.

import type { Database } from 'bun:sqlite';

import { openAnnotations } from '../../annotations';
import type { CitationLink } from '../../annotations';
import { datasetVersion } from '../../db-version';
import { linkedRefOf, recordKey } from '../record';

// The Link of a citation, with its reference.
interface LinkedCitation {
  url: string;
  recordId: number | null;
  link: CitationLink;
}

export function openRecordLinks(db: Database) {
  const annotations = openAnnotations(db);
  // Each church-book reference, by its page. The module reads them again after
  // the dataset changes. A Conversion removes a reference (ADR-0016), and its
  // Citation is not a pin (ADR-0039).
  let index: {
    version: string;
    byKey: Map<string, number[]>;
    byId: Map<number, { url: string; recordId: number | null }>;
    urls: Set<string>;
  } | null = null;

  function indexed() {
    const now = datasetVersion(db);
    if (index?.version === now) return index;
    const rows = db
      .query<{ id: number; page: string | null; role: string | null }, []>(
        `SELECT id, page, role FROM citations
         WHERE entry_id IS NULL AND (page LIKE 'http%' OR role IS NOT NULL)
         ORDER BY id`
      )
      .all();
    const byKey = new Map<string, number[]>();
    const byId = new Map<number, { url: string; recordId: number | null }>();
    for (const row of rows) {
      const ref = linkedRefOf(row.page, row.role);
      if (ref === null) continue;
      byId.set(row.id, ref);
      const key = recordKey(ref);
      byKey.set(key, [...(byKey.get(key) ?? []), row.id]);
    }
    index = {
      version: now,
      byKey,
      byId,
      urls: new Set([...byKey.values()].flat().map((id) => byId.get(id)!.url))
    };
    return index;
  }

  function idsOf(key: string) {
    return indexed().byKey.get(key) ?? [];
  }

  // The count of changes from this process. The changes of another process show
  // in the SQLite data_version.
  let writes = 0;

  function linkOf(key: string) {
    return annotations.firstLink(idsOf(key));
  }

  function write(key: string, link: CitationLink | null) {
    annotations.swap(idsOf(key), link);
    writes += 1;
  }

  return {
    linkOf,

    // Writes the Link into every citation of the key, or clears the Link.
    write,

    countOf(key: string) {
      return idsOf(key).length;
    },

    cites(key: string) {
      return indexed().byKey.has(key);
    },

    // True when the reference of a citation is at the URL.
    citesUrl(url: string) {
      return indexed().urls.has(url);
    },

    change<T>(change: () => T) {
      return db.transaction(change).immediate();
    },

    // Every citation with a Link, in the stored order.
    linked(): LinkedCitation[] {
      const { byId } = indexed();
      return annotations.linked().flatMap(({ id, link }) => {
        const ref = byId.get(id);
        return ref === undefined ? [] : [{ ...ref, link }];
      });
    },

    // The stamp changes when the Conversions change, from this process or
    // another.
    stamp() {
      return `${datasetVersion(db)}.${writes}`;
    },

    // The citations that get a Conversion of the key.
    idsOf
  };
}

export type RecordLinks = ReturnType<typeof openRecordLinks>;
