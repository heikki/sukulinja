// The Annotation of a Citation: the data that the app adds to it (ADR-0013).
// This is its Conversion or Match, the page that an older Conversion on an
// Image moved aside (its original page), and whether the app made the Citation.
//
// Only this module knows the columns of an Annotation. Only `entries/` knows
// which of them an Entry holds for its Citations (ADR-0026). The Citations read
// those through CITATIONS_READ as their own columns. This module works on
// single Citation rows. The import, the export and the Conversions use it.

import type { Database, SQLQueryBindings } from 'bun:sqlite';

import type { Box, Provenance } from '@/common/types';

import { CITATIONS_READ } from './entries';

// The location of a record from a Conversion or a Match. This is an Image of a
// Volume, with the Box of the entry in pixels of the full-size Image, or only
// the Volume. `volume` is the label of the Volume. The file id of the Image
// tells its filming.
export interface CitationLink {
  volumeId: string;
  volume: string;
  image?: number;
  fileId?: string;
  box?: Box;
  by: Provenance;
}

export interface Annotation {
  link: CitationLink | null;
}

export const NO_ANNOTATION: Annotation = { link: null };

// The location and the values of a Citation, except its Annotation.
export interface CitationValues {
  scopeType: string;
  scopeId: number;
  sourceId: number | null;
  sortOrder: number;
  page: string | null;
  event: string | null;
  role: string | null;
  quality: number | null;
  dataDate: string | null;
  text: string | null;
  // The Entry that it cites. The Entry holds the source, page, Event, text and
  // link, so those values are then null.
  entryId?: number | null;
}

const COLUMNS = [
  'link_volume_id',
  'link_volume',
  'link_image',
  'link_file_id',
  'link_box_left',
  'link_box_top',
  'link_box_width',
  'link_box_height',
  'link_by'
] as const;

type Column = (typeof COLUMNS)[number];
type Row = Partial<Record<string, SQLQueryBindings | undefined>>;

// The columns of an Annotation. A query selects them with its own columns and
// gives them to annotationOf.
export function annotationColumnsSql(alias?: string) {
  const at = alias === undefined ? '' : `${alias}.`;
  return COLUMNS.map((c) => `${at}${c}`).join(', ');
}

function text(value: SQLQueryBindings | undefined) {
  return typeof value === 'string' ? value : null;
}

function int(value: SQLQueryBindings | undefined) {
  return typeof value === 'number' ? value : null;
}

function linkOf(row: Row): CitationLink | null {
  const volumeId = text(row.link_volume_id);
  if (volumeId === null) return null;
  const link: CitationLink = {
    volumeId,
    volume: text(row.link_volume) ?? volumeId,
    by: row.link_by as Provenance
  };
  const image = int(row.link_image);
  const fileId = text(row.link_file_id);
  const left = int(row.link_box_left);
  if (image !== null) link.image = image;
  if (fileId !== null) link.fileId = fileId;
  if (left !== null) {
    link.box = {
      left,
      top: int(row.link_box_top)!,
      width: int(row.link_box_width)!,
      height: int(row.link_box_height)!
    };
  }
  return link;
}

// The Annotation in a whole citations row. A column that an older schema did
// not have reads as empty.
export function annotationOf(row: Row): Annotation {
  return { link: linkOf(row) };
}

// A whole citations row, with its Annotation columns read into one Annotation.
export function annotated<T extends object>(row: T) {
  const rest: Partial<T> = { ...row };
  for (const column of COLUMNS) Reflect.deleteProperty(rest, column);
  return { ...(rest as Omit<T, Column>), annotation: annotationOf(row) };
}

const NO_LINK = {
  $volumeId: null,
  $volume: null,
  $image: null,
  $fileId: null,
  $left: null,
  $top: null,
  $width: null,
  $height: null,
  $by: null
};

function linkParams(link: CitationLink | null) {
  if (link === null) return NO_LINK;
  const { box } = link;
  return {
    ...NO_LINK,
    $volumeId: link.volumeId,
    $volume: link.volume,
    $image: link.image ?? null,
    $fileId: link.fileId ?? null,
    ...(box === undefined
      ? {}
      : {
          $left: box.left,
          $top: box.top,
          $width: box.width,
          $height: box.height
        }),
    $by: link.by
  };
}

const SET_LINK = `link_volume_id = $volumeId, link_volume = $volume,
  link_image = $image, link_file_id = $fileId,
  link_box_left = $left, link_box_top = $top,
  link_box_width = $width, link_box_height = $height,
  link_by = $by`;

const LINK_COLUMNS = COLUMNS.filter((c) => c.startsWith('link_')).join(', ');

interface LinkRow extends Row {
  id: number;
}

export function openAnnotations(db: Database) {
  const insertRow = db.prepare(
    `INSERT INTO citations (scope_type, scope_id, source_id, sort_order,
       page, event, role, quality, data_date, text,
       ${LINK_COLUMNS}, entry_id)
     VALUES ($scopeType, $scopeId, $sourceId, $sortOrder, $page, $event,
       $role, $quality, $dataDate, $text, $volumeId, $volume,
       $image, $fileId, $left, $top, $width, $height, $by, $entryId)`
  );
  const swapRows = db.prepare(
    `UPDATE citations SET ${SET_LINK}
     WHERE id IN (SELECT value FROM json_each($ids))`
  );
  const firstLinkQuery = db.prepare<LinkRow, [string]>(
    `SELECT id, ${LINK_COLUMNS} FROM ${CITATIONS_READ}
     WHERE id IN (SELECT value FROM json_each(?))
       AND link_volume_id IS NOT NULL
     ORDER BY id LIMIT 1`
  );
  const linkedQuery = db.prepare<LinkRow, []>(
    `SELECT id, ${LINK_COLUMNS} FROM ${CITATIONS_READ}
     WHERE link_volume_id IS NOT NULL ORDER BY id`
  );

  return {
    // Stores a new Citation row as given and gives its id.
    insert(values: CitationValues, annotation = NO_ANNOTATION) {
      const res = insertRow.run({
        $scopeType: values.scopeType,
        $scopeId: values.scopeId,
        $sourceId: values.sourceId,
        $sortOrder: values.sortOrder,
        $page: values.page,
        $event: values.event,
        $role: values.role,
        $quality: values.quality,
        $dataDate: values.dataDate,
        $text: values.text,
        ...linkParams(annotation.link),
        $entryId: values.entryId ?? null
      });
      return Number(res.lastInsertRowid);
    },

    // Writes a Conversion or a Match into the Citations, or clears it for a
    // Discard. Their page stays the page of the reference (ADR-0039).
    swap(ids: number[], link: CitationLink | null) {
      swapRows.run({ ...linkParams(link), $ids: JSON.stringify(ids) });
    },

    // The link of the first linked Citation, or null.
    firstLink(ids: number[]) {
      const row = firstLinkQuery.get(JSON.stringify(ids));
      return row === null ? null : linkOf(row);
    },

    // Every Citation with a link, in the stored order.
    linked() {
      return linkedQuery
        .all()
        .map((row) => ({ id: row.id, link: linkOf(row)! }));
    }
  };
}

export type Annotations = ReturnType<typeof openAnnotations>;
