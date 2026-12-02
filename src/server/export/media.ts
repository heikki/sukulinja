// The media of a dataset in GEDCOM 7:
//
// - Each OBJE of a person, family, event or citation becomes an OBJE record
//   with its FILEs, and a link to the record with the CROP and TITL.
// - Each Photo with no link becomes an OBJE record with no pointer to it.
// - A Tag is an OBJE of a person, and its record has a note that the app added
//   it (ADR-0017).
//
// The GEDZIP keeps each file under its import path, when that path is safe. So
// the names stay readable.

import { extname } from 'node:path';

import { mimeOf } from '../gedcom/media-refs';
import { line, optional, pointer } from '../gedcom/writer';
import type { OutLine } from '../gedcom/writer';
import type { ExportRows, MediaLinkRow, MediaRow } from './rows';
import { ownerKey } from './rows';

const SCHEME_RE = /^[a-z][a-z0-9+.-]*:/iu;

function plainPath(path: string) {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

// True for a path that the archive can keep as it is: relative, inside the
// archive, and not the entry of the dataset.
function isSafe(path: string) {
  return (
    path !== '' &&
    path !== 'gedcom.ged' &&
    !path.startsWith('/') &&
    !path.includes('\\') &&
    !SCHEME_RE.test(path) &&
    !path.split('/').includes('..')
  );
}

// GEDCOM 7 writes a FILE as a URL.
function fileUrl(path: string) {
  return path.split('/').map(encodeURIComponent).join('/');
}

function cropOf(rows: MediaLinkRow[]) {
  const row = rows.find(
    (r) =>
      r.crop_top !== null ||
      r.crop_left !== null ||
      r.crop_width !== null ||
      r.crop_height !== null
  );
  if (row === undefined) return [];
  return [
    line('CROP', null, [
      ...optional('TOP', row.crop_top === null ? null : String(row.crop_top)),
      ...optional(
        'LEFT',
        row.crop_left === null ? null : String(row.crop_left)
      ),
      ...optional(
        'HEIGHT',
        row.crop_height === null ? null : String(row.crop_height)
      ),
      ...optional(
        'WIDTH',
        row.crop_width === null ? null : String(row.crop_width)
      )
    ])
  ];
}

function formOf(row: MediaRow) {
  return (
    row.format ??
    mimeOf(extname(row.file_path).slice(1)) ??
    'application/octet-stream'
  );
}

export function mediaExport(
  rows: ExportRows,
  takenXrefs: Set<string>,
  notes: (ownerType: string, ownerId: number) => OutLine[]
) {
  const records: OutLine[] = [];
  // The entries of the archive, by their stored file.
  const entries = new Map<string, string>();
  const used = new Set<string>();
  let counter = 0;

  function newXref() {
    for (;;) {
      counter += 1;
      const xref = `@M${counter}@`;
      if (!takenXrefs.has(xref)) return xref;
    }
  }

  function entryOf(row: MediaRow) {
    const known = entries.get(row.file_path);
    if (known !== undefined) return known;
    const imported = plainPath(row.original_path ?? '');
    const entry =
      isSafe(imported) && !used.has(imported)
        ? imported
        : `media/${row.file_path}`;
    entries.set(row.file_path, entry);
    used.add(entry);
    return entry;
  }

  function fileOf(row: MediaRow) {
    return line('FILE', fileUrl(entryOf(row)), [line('FORM', formOf(row))]);
  }

  // One OBJE line for each OBJE of the holder, in order. The notes went with
  // its first stored file.
  function linksOf(scopeType: string, scopeId: number) {
    const groups = new Map<number, MediaLinkRow[]>();
    for (const row of rows.mediaOf(ownerKey(scopeType, scopeId))) {
      const group = groups.get(row.object_order);
      if (group === undefined) groups.set(row.object_order, [row]);
      else group.push(row);
    }
    return [...groups.values()].map((group) => {
      const xref = newXref();
      const first = group.reduce((a, b) => (a.id < b.id ? a : b));
      records.push({
        tag: 'OBJE',
        xref,
        children: [...group.map(fileOf), ...notes('media_link', first.id)]
      });
      return pointer('OBJE', xref, [
        ...cropOf(group),
        ...optional('TITL', group[0]!.title)
      ]);
    });
  }

  // The records of the Photos with no link, after all links are written.
  function unlinked(): OutLine[] {
    return rows.unlinkedMedia.map((row) => ({
      tag: 'OBJE',
      xref: newXref(),
      children: [fileOf(row)]
    }));
  }

  return { linksOf, unlinked, records, entries };
}
