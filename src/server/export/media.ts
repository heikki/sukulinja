// The media of a dataset in GEDCOM 7:
//
// - Each OBJE of a person, family, event or citation becomes an OBJE record
//   with its FILEs, and a link to the record with the CROP.
// - Each Photo with no link becomes an OBJE record with no pointer to it.
// - A Tag is an OBJE of a person, and its record has a note that the app added
//   it (ADR-0017).
// - The Origin of a Photo is a SOUR of each of its records (ADR-0044).
// - The title of a Photo is the TITL of its FILE. Its description is a NOTE of
//   each of its records (ADR-0045).
// - The date and the place of a Photo are the _DATE and the _PLAC of each of
//   its records (ADR-0047). The header declares these tags (EXTENSION_TAGS).
// - The links of a holder are in the order of the Timeline, after the first
//   link (rows.ts).
//
// The GEDZIP keeps each file under its import path, when that path is safe. So
// the names stay readable.

import { extname } from 'node:path';

import { mimeOf } from '@/server/gedcom/media-refs';
import { line, optional, pointer } from '@/server/gedcom/writer';
import type { OutLine } from '@/server/gedcom/writer';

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

// The tags that the export adds to an OBJE record, and their URIs for the
// SCHMA of the header. GEDCOM 7 gives no date or place to an OBJE record. So
// _DATE and _PLAC are the standard DATE and PLAC, relocated to it.
export const EXTENSION_TAGS = new Map([
  ['_DATE', 'https://gedcom.io/terms/v7/DATE'],
  ['_PLAC', 'https://gedcom.io/terms/v7/PLAC']
]);

export function mediaExport(
  rows: ExportRows,
  takenXrefs: Set<string>,
  sourceXref: Map<number, string>
) {
  const records: OutLine[] = [];
  const entries = new Map<string, string>();
  const used = new Set<string>();
  let counter = 0;
  // The extension tags that the records use.
  const tags = new Set<string>();

  // The date and the place of the files of a record. A record has more than
  // one file only from an import. Then the first date and place count.
  function whenAndWhere(group: MediaRow[]) {
    const date = group.find((row) => row.date_text !== null)?.date_text;
    const place = group.find((row) => row.place !== null)?.place;
    const said = [
      ...optional('_DATE', date ?? null),
      ...optional('_PLAC', place ?? null)
    ];
    for (const l of said) tags.add(l.tag);
    return said;
  }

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
    return line('FILE', fileUrl(entryOf(row)), [
      line('FORM', formOf(row)),
      ...optional('TITL', row.title)
    ]);
  }

  // One NOTE for each description of the files of a record.
  function descriptionsOf(group: MediaRow[]) {
    const said = new Set(
      group.flatMap((row) =>
        row.description === null ? [] : [row.description]
      )
    );
    return [...said].map((text) => line('NOTE', text));
  }

  // One SOUR for each Origin of the files of a record.
  function originsOf(group: MediaRow[]) {
    const xrefs = new Set(
      group.flatMap((row) => {
        const xref =
          row.source_id === null ? undefined : sourceXref.get(row.source_id);
        return xref === undefined ? [] : [xref];
      })
    );
    return [...xrefs].map((xref) => pointer('SOUR', xref));
  }

  // One OBJE line for each OBJE of the holder, in order.
  function linksOf(scopeType: string, scopeId: number) {
    const groups = new Map<number, MediaLinkRow[]>();
    for (const row of rows.mediaOf(ownerKey(scopeType, scopeId))) {
      const group = groups.get(row.object_order);
      if (group === undefined) groups.set(row.object_order, [row]);
      else group.push(row);
    }
    return [...groups.values()].map((group) => {
      const xref = newXref();
      records.push({
        tag: 'OBJE',
        xref,
        children: [
          ...group.map(fileOf),
          ...descriptionsOf(group),
          ...originsOf(group),
          ...whenAndWhere(group)
        ]
      });
      return pointer('OBJE', xref, cropOf(group));
    });
  }

  function unlinked(): OutLine[] {
    return rows.unlinkedMedia.map((row) => ({
      tag: 'OBJE',
      xref: newXref(),
      children: [
        fileOf(row),
        ...descriptionsOf([row]),
        ...originsOf([row]),
        ...whenAndWhere([row])
      ]
    }));
  }

  return { linksOf, unlinked, records, entries, tags };
}
