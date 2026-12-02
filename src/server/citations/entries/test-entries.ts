// A dataset for the Entry tests (ADR-0026): four people, one couple, and the
// Images of a baptism Volume to cite.

import { join } from 'node:path';

import { NO_FIELDS } from '@/common/entry-events';
import type { EntryFields } from '@/common/entry-events';
import type { Ticked } from '@/common/entry-offers';
import type { VolumeCitation } from '@/common/types';

import type { NewChange } from '../../changes/changes';
import { openDb } from '../../datasets/db';
import { fileId } from '../astia/memory-astia';
import { memoryParishes } from '../astia/parishes';
import { juvaAstia, VOLUMES } from '../astia/test-parish';
import { createCitations } from '../citations';
import { openImages } from '../images';
import { referencesFor } from '../myheritage/test-pins';

export const BAPTISMS = VOLUMES['juva-3'];
export const BOX = { left: 100, top: 200, width: 500, height: 50 };
export const MOVED = { left: 50, top: 60, width: 400, height: 40 };

// An entry on Image `image` of the baptisms, as the Scan viewer gives it.
export function at(image: number, box = BOX) {
  return {
    volumeId: 'juva-3',
    image,
    fileId: fileId('juva-3', image, 'full'),
    box
  };
}

// A baptism at that location, with its Event chosen in the Entry pane. The
// default fields are empty, and no line is ticked.
export function baptism(
  image: number,
  box = BOX,
  said: { fields?: EntryFields; ticked?: Ticked[] } = {}
) {
  return {
    ...at(image, box),
    event: 'CHR' as const,
    fields: said.fields ?? NO_FIELDS,
    ticked: said.ticked ?? []
  };
}

// Matti (1) and Liisa (2) are married in family 1. Juho (3) and Kalle (4) have
// no family. Matti has a Birth (1) and a Christening (2). Each of the first
// three people has an own Citation with the same id. The Images are 1000×800
// pixels. The dataset is in `dir`.
export function entriesDataset(dir: string) {
  const db = openDb(join(dir, 'db.sqlite'));
  db.run(`INSERT INTO persons (id, xref) VALUES (1, '@I1@'), (2, '@I2@'),
    (3, '@I3@'), (4, '@I4@')`);
  db.run(
    "INSERT INTO families (id, xref, husband_id, wife_id) VALUES (1, '@F1@', 1, 2)"
  );
  db.run(`INSERT INTO facts (id, scope_type, scope_id, tag, date_text)
    VALUES (1, 'person', 1, 'BIRT', '3 MAR 1795'),
      (2, 'person', 1, 'CHR', '12 MAR 1795')`);
  db.run(`INSERT INTO citations (id, scope_type, scope_id, text)
    VALUES (1, 'person', 1, 'Matti'), (2, 'person', 2, 'Liisa'),
      (3, 'person', 3, 'Juho')`);
  const astia = juvaAstia();
  async function sizeOf() {
    return await Promise.resolve({ width: 1000, height: 800 });
  }
  const changes: NewChange[] = [];
  const citations = createCitations(db, {
    images: openImages({ astia, parishes: memoryParishes(), sizeOf }),
    references: referencesFor(dir, db, { astia, sizeOf }),
    changed: (c) => {
      changes.push(c);
    }
  });
  return { db, citations, entries: citations.entries, changes };
}

// The result of `make` or `edit`. The function fails the test when the result
// is not a success.
export function made(rows: VolumeCitation[] | { rejected: string } | null) {
  if (rows === null) throw new Error('not made');
  if ('rejected' in rows) throw new Error(rows.rejected);
  return rows;
}
