// The media that a dataset keeps: the media of a person or family, and the
// Photos with no link. The copy into the media/ folder of a dataset
// (import/media-ingest.ts) and the rows in its database (import/gedcom.ts) both
// use this one rule. So the two cannot disagree.
//
// The module reads each OBJE under a person or family, at any depth (on the
// record, its events, its citations). It makes one reference for each FILE. An
// OBJE is either written out where it is used (GEDCOM 5.5.1, MyHeritage), or
// points to an OBJE record with the FILEs (GEDCOM 7). In the second case, the
// link has its CROP and TITL.

import { extname } from 'node:path';

import { PICTURE_TYPES } from '@/shared/picture-types';

import { astiaImageOf } from './astia-links';
import { childValue, findChild, findChildren, toInt } from './parser';
import type { GedNode } from './parser';

const POINTER_RE = /^@[^@]+@$/;

// The FORM of a FILE as GEDCOM 7 writes it: a MIME type. GEDCOM 5.5.1 gives the
// file extension.
const FORM_MIME: Record<string, string> = {
  ...PICTURE_TYPES,
  tif: 'image/tiff',
  tiff: 'image/tiff',
  bmp: 'image/bmp',
  pdf: 'application/pdf',
  mp4: 'video/mp4',
  mov: 'video/quicktime'
};

export function mimeOf(form: string | null) {
  if (form === null) return null;
  return FORM_MIME[form.toLowerCase()] ?? form;
}

export function formatOfPath(path: string) {
  return FORM_MIME[extname(path).slice(1).toLowerCase()] ?? null;
}

// This FORM tells nothing of the format of a FILE. Our export writes it for an
// unknown format.
export const UNKNOWN_FORM = 'application/octet-stream';

// The format of a FILE from its FORM. The extension of the file tells it when
// the FORM is missing, is no MIME type, or tells nothing.
function formatOfFile(file: GedNode) {
  const mime = mimeOf(childValue(file, 'FORM'));
  const tells = mime?.includes('/') === true && mime !== UNKNOWN_FORM;
  return tells ? mime : (formatOfPath(file.value ?? '') ?? mime);
}

export type ObjectRecords = Map<string, GedNode>;

// An Astia Image from a Conversion is not media of the dataset
// (import/links.ts).
function isAstiaImage(record: GedNode) {
  const file = findChild(record, 'FILE');
  return (
    file?.value !== undefined &&
    astiaImageOf(file.value, childValue(file, 'TITL') ?? null) !== null
  );
}

export function objectRecords(roots: GedNode[]): ObjectRecords {
  return new Map(
    roots
      .filter(
        (r) => r.tag === 'OBJE' && r.xref !== undefined && !isAstiaImage(r)
      )
      .map((r) => [r.xref!, r])
  );
}

export interface MediaRef {
  // It is the source of the copy, and the media row keeps it as the original
  // path.
  path: string;
  format: string | null;
  crop: {
    top: number | null;
    left: number | null;
    width: number | null;
    height: number | null;
  };
  primary: boolean;
  title: string | null;
  order: number;
  // One OBJE can give many FILEs.
  object: number;
}

function cropOf(holder: GedNode) {
  const crop = findChild(holder, 'CROP');
  function side(tag: string) {
    return crop === undefined ? null : toInt(findChild(crop, tag)?.value);
  }
  return {
    top: side('TOP'),
    left: side('LEFT'),
    width: side('WIDTH'),
    height: side('HEIGHT')
  };
}

// The OBJE lines directly under one line. For each, it gives the OBJE with its
// FILEs: the line itself when it is written out, else the record that it points
// to. A pointer to no record gives nothing.
export function objectsOf(holder: GedNode, records: ObjectRecords) {
  return findChildren(holder, 'OBJE').flatMap((link) => {
    if (!POINTER_RE.test(link.value ?? '')) return [{ link, files: link }];
    const record = records.get(link.value!);
    return record === undefined ? [] : [{ link, files: record }];
  });
}

export function mediaRefsOf(holder: GedNode, records: ObjectRecords) {
  const refs: MediaRef[] = [];
  objectsOf(holder, records).forEach(({ link, files }, object) => {
    const primary = findChild(link, '_PRIM')?.value === 'Y';
    const linkTitle = childValue(link, 'TITL') ?? childValue(files, 'TITL');
    for (const file of findChildren(files, 'FILE')) {
      const path = file.value;
      if (path === undefined || path === '') continue;
      refs.push({
        path,
        format: formatOfFile(file),
        // MyHeritage puts the CROP of a face under the FILE. GEDCOM 7 puts it
        // on the link.
        crop: cropOf(findChild(file, 'CROP') === undefined ? link : file),
        primary,
        title: linkTitle ?? childValue(file, 'TITL'),
        order: refs.length,
        object
      });
    }
  });
  return refs;
}

function allMediaRefs(roots: GedNode[]) {
  const records = objectRecords(roots);
  const refs: MediaRef[] = [];
  function walk(node: GedNode) {
    refs.push(...mediaRefsOf(node, records));
    for (const child of node.children) walk(child);
  }
  for (const root of roots) {
    if (root.tag === 'INDI' || root.tag === 'FAM') walk(root);
  }
  return refs;
}

export interface UnlinkedPhoto {
  record: GedNode;
  files: Array<{ file: GedNode; path: string; format: string | null }>;
}

// A record with no pictures is not a Photo. A record that a source record
// points to has a link, although not to a person.
export function unlinkedPhotos(roots: GedNode[]): UnlinkedPhoto[] {
  const pointed = new Set<string>();
  function walk(node: GedNode) {
    for (const child of node.children) {
      if (child.tag === 'OBJE' && POINTER_RE.test(child.value ?? '')) {
        pointed.add(child.value!);
      }
      walk(child);
    }
  }
  for (const root of roots) walk(root);
  return [...objectRecords(roots)]
    .filter(([xref]) => !pointed.has(xref))
    .map(([, record]) => ({
      record,
      files: findChildren(record, 'FILE').flatMap((file) => {
        const path = file.value ?? '';
        const format = formatOfFile(file);
        return path !== '' && format?.startsWith('image/') === true
          ? [{ file, path, format }]
          : [];
      })
    }))
    .filter((photo) => photo.files.length > 0);
}

export function storedPaths(roots: GedNode[]) {
  return [
    ...allMediaRefs(roots).map((r) => r.path),
    ...unlinkedPhotos(roots).flatMap((p) => p.files.map((f) => f.path))
  ];
}

// The possible local paths of a FILE: as written, and percent-decoded. GEDCOM 7
// writes a FILE as a URL (`photo%201.jpg` for `photo 1.jpg`).
export function localPaths(file: string) {
  try {
    const decoded = decodeURIComponent(file);
    return decoded === file ? [file] : [file, decoded];
  } catch {
    return [file];
  }
}
