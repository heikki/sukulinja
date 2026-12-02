// The MyHeritage Church-book references, as the References port gives them to
// the rest of the Citations code (../references.ts). The module reads them from
// the page and the text of a citation. It resolves and saves them through the
// Scans of the dataset. A Citation made in the app is never a reference,
// whatever its pages (ADR-0016).

import type { Database } from 'bun:sqlite';

import { isoDate, typedDate } from '@/common/dates';
import { plainRecord } from '@/common/record-text';

import { annotated, annotationColumnsSql } from '../annotations';
import { CITATIONS_READ } from '../entries';
import type { References } from '../references';
import type { RecordLinks } from './pins/record-links';
import {
  churchBookRefOf,
  indexEventDateOf,
  indexRoleOf,
  readRecord,
  recordKey,
  referencePageOf
} from './record';
import type { ChurchBookRef } from './record';
import type { Scans } from './scans';
import { findAllOnImage } from './vision/find';

// True for the page of a MyHeritage record. The text of such a citation is the
// transcription of the record.
function isRecordPage(page: string | null) {
  return page !== null && /^https?:/.test(page) && page.includes('myheritage.');
}

interface TextRow {
  id: number;
  text: string | null;
  role: string | null;
}

// The date of the Event of an index reference, as a GEDCOM date. This is the
// date of the baptism or the marriage, not of the birth (ADR-0039). The result
// is null for a rippikirja reference.
function entryDateOf(ref: ChurchBookRef, plain: string) {
  if (ref.date === null) return null;
  const date = indexEventDateOf(plain);
  return date === null ? null : typedDate(isoDate(date));
}

export function referencesOf(
  scans: Scans,
  { db, links }: { db: Database; links: RecordLinks }
): References<ChurchBookRef> {
  const rowOf = db.prepare<TextRow, [number]>(
    `SELECT id, text, role, ${annotationColumnsSql()} FROM ${CITATIONS_READ} WHERE id = ?`
  );

  return {
    refOf: ({ page, text, role, entryId }) =>
      entryId === null ? churchBookRefOf(page, text, role) : null,
    recordKey,
    recordOf: ({ page, text, role, entryId }) =>
      entryId === null && isRecordPage(referencePageOf(page, role))
        ? readRecord(text ?? '')
        : null,
    resolve: scans.resolveRef,
    stamp: scans.stamp,
    volumeLinks: async (volumeId, refs) =>
      await scans.volumeLinks(volumeId, refs),
    archiveLinks: async (archiveId, refs) =>
      await scans.archiveLinks(archiveId, refs),
    convert: async (ref, target, volume) =>
      await scans.convertRef(ref, target, volume),
    discard: async (ref, at) => await scans.discardRef(ref, at),
    volumeChoices: async (ref) => await scans.volumeChoices(ref),
    findAllOnImage: async (refs, at, reader) =>
      await findAllOnImage(scans, at, refs, reader),

    converts(ref) {
      return links.idsOf(recordKey(ref)).flatMap((id) => {
        const row = rowOf.get(id);
        if (row === null) return [];
        const { text, annotation } = annotated(row);
        const { link } = annotation;
        const atEntry =
          link?.by === 'hand' &&
          link.fileId !== undefined &&
          link.box !== undefined;
        if (!atEntry) return [];
        const role = indexRoleOf(row.role);
        const plain = plainRecord(readRecord(text ?? ''));
        return [
          {
            id,
            text: plain,
            role,
            bookPage: ref.page,
            date: entryDateOf(ref, plain ?? '')
          }
        ];
      });
    }
  };
}
