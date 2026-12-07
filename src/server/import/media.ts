// Imports the media of a GEDCOM into the database. Each media file gets a link
// to its holder: a person, a family, an event or a citation. The Photos with no
// link are kept alone. The CROP of a person makes their link their Tag
// (ADR-0020, ADR-0038). The first SOUR of an OBJE record that points to a source
// with a title is the Origin of its files (ADR-0044). The TITL and the NOTEs of
// an OBJE are the title and the description of its Photos (ADR-0045).

import { mediaRefsOf, objectsOf } from '@/server/gedcom/media-refs';
import type {
  MediaRef,
  ObjectRecords,
  UnlinkedPhoto
} from '@/server/gedcom/media-refs';
import { findChildren } from '@/server/gedcom/parser';
import type { GedNode } from '@/server/gedcom/parser';

import type { ImportStatements, Scope } from './statements';
import type { LineReader } from './unstored';

export type MediaResolver = (originalRelpath: string) => string | null;

type MediaScope = Scope | 'fact' | 'citation';

// The media of one line, with the primary one first. GEDCOM 7 takes the first
// as the preferred one. The OBJEs also get numbers in that order, as an export
// writes them.
function primaryFirst(refs: MediaRef[]) {
  const ordered = [
    ...refs.filter((r) => r.primary),
    ...refs.filter((r) => !r.primary)
  ];
  const objects = new Map<number, number>();
  return ordered.map((r, order) => {
    if (!objects.has(r.object)) objects.set(r.object, objects.size);
    return { ...r, order, objectOrder: objects.get(r.object)! };
  });
}

interface MediaLinker {
  sql: ImportStatements;
  lines: LineReader;
  count: (kind: 'media' | 'mediaLinks') => void;
  resolve: MediaResolver;
  records: ObjectRecords;
  // The id of each source with a title, by its xref.
  origins: ReadonlyMap<string, number>;
  // The text of the NOTEs under a line, or null for none.
  noteTextOf: (node: GedNode) => string | null;
}

export function mediaLinker({
  sql,
  lines,
  count,
  resolve,
  records,
  origins,
  noteTextOf
}: MediaLinker) {
  const { use, take, takeAll } = lines;

  // The source of the first SOUR of a record that points to a source with a
  // title. A written-out OBJE has no SOUR. The lines under the SOUR, such as a
  // PAGE, are not kept.
  function originOf(files: GedNode) {
    for (const sour of findChildren(files, 'SOUR')) {
      const id = origins.get(sour.value ?? '');
      if (id === undefined) continue;
      use(sour);
      return id;
    }
    return null;
  }

  function setOrigin(mediaId: number, files: GedNode) {
    const origin = originOf(files);
    if (origin !== null) sql.setMediaOrigin.run(origin, mediaId);
  }

  // The first title and the first description that a Photo gets stay, as its
  // Origin does. The linker reads the notes of an OBJE one time. The texts get
  // the same form as an edit in the app gives them (describePhoto).
  const described = new Map<GedNode, string | null>();
  function describe(mediaId: number, title: string | null, files: GedNode) {
    if (!described.has(files)) described.set(files, noteTextOf(files));
    const description = described.get(files)?.trim() ?? '';
    const line = title?.replaceAll(/\s+/gu, ' ').trim() ?? '';
    if (line !== '') sql.setMediaTitle.run(line, mediaId);
    if (description !== '') {
      sql.setMediaDescription.run(description, mediaId);
    }
  }

  function resolveMediaId(
    storedPath: string,
    originalPath: string,
    format: string | null
  ) {
    const existing = sql.getMediaByPath.get(storedPath);
    if (existing !== null) return existing.id;
    const res = sql.insertMedia.get({
      $file_path: storedPath,
      $format: format,
      $original_path: originalPath
    })!;
    count('media');
    return res.id;
  }

  function insertLink(
    link: {
      mediaId: number;
      scope: MediaScope;
      scopeId: number;
      objectOrder: number;
      order: number;
    },
    crop: MediaRef['crop'] | null
  ) {
    const res = sql.insertMediaLink.run({
      $media_id: link.mediaId,
      $scope_type: link.scope,
      $scope_id: link.scopeId,
      $object_order: link.objectOrder,
      $crop_top: crop?.top ?? null,
      $crop_left: crop?.left ?? null,
      $crop_width: crop?.width ?? null,
      $crop_height: crop?.height ?? null,
      $sort_order: link.order
    });
    count('mediaLinks');
    return Number(res.lastInsertRowid);
  }

  // Writes a media row for the stored file and a link to it from its holder.
  // Files with the same content share the row. The Box of a person makes the
  // link their Tag (ADR-0020). Only the first Box in the Photo counts, because
  // a person has one Tag in a Photo. The result is null when the store of the
  // file failed. The media ingest reports that failure.
  function importMediaLink(
    ref: MediaRef & { objectOrder: number },
    { scope, scopeId }: { scope: MediaScope; scopeId: number },
    files: GedNode
  ) {
    const storedPath = resolve(ref.path);
    if (storedPath === null) return null;
    const mediaId = resolveMediaId(storedPath, ref.path, ref.format);
    setOrigin(mediaId, files);
    describe(mediaId, ref.title, files);
    const { crop } = ref;
    const link = {
      mediaId,
      scope,
      scopeId,
      objectOrder: ref.objectOrder,
      order: ref.order
    };
    if (scope !== 'person') return insertLink(link, crop);
    const boxed = Object.values(crop).every((side) => side !== null);
    const tag = boxed && takeTag(mediaId, scopeId);
    return insertLink(link, tag ? crop : null);
  }

  function markCrop(holder: GedNode) {
    const crop = take(holder, 'CROP');
    if (crop === undefined) return;
    for (const side of ['TOP', 'LEFT', 'HEIGHT', 'WIDTH']) take(crop, side);
  }

  function markMediaLines(link: GedNode, files: GedNode) {
    use(link);
    use(files);
    take(link, 'TITL');
    markCrop(link);
    for (const file of takeAll(files, 'FILE')) {
      take(file, 'FORM');
      take(file, 'TITL');
      markCrop(file);
    }
  }

  // A person has one Tag in a Photo, by "<media>:<person>".
  const tags = new Set<string>();

  function takeTag(mediaId: number, personId: number) {
    const key = `${mediaId}:${personId}`;
    if (tags.has(key)) return false;
    tags.add(key);
    return true;
  }

  function importMediaLinks(
    holder: GedNode,
    scope: MediaScope,
    scopeId: number
  ) {
    const objects = objectsOf(holder, records);
    for (const { link, files } of objects) markMediaLines(link, files);
    for (const ref of primaryFirst(mediaRefsOf(holder, records))) {
      const { files } = objects[ref.object]!;
      importMediaLink(ref, { scope, scopeId }, files);
    }
  }

  // A SOUR of the record is the Origin of each Photo, its TITL and NOTEs their
  // title and description. A FILE can have its own TITL, which counts only
  // when the record has none, as for a Photo with a link.
  function importUnlinkedPhotos(photos: UnlinkedPhoto[]) {
    for (const { record, files } of photos) {
      use(record);
      const recordTitle = take(record, 'TITL')?.value ?? null;
      for (const { file, path, format } of files) {
        use(file);
        take(file, 'FORM');
        const fileTitle = take(file, 'TITL')?.value ?? null;
        const storedPath = resolve(path);
        if (storedPath === null) continue;
        const mediaId = resolveMediaId(storedPath, path, format);
        setOrigin(mediaId, record);
        describe(mediaId, recordTitle ?? fileTitle, record);
      }
    }
  }

  return { importMediaLinks, importUnlinkedPhotos };
}
