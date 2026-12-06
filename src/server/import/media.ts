// Imports the media of a GEDCOM into the database. Each media file gets a link
// to its holder: a person, a family, an event or a citation. The Photos with no
// link are kept alone. The CROP of a person makes their link their Tag
// (ADR-0020, ADR-0038). The first SOUR of an OBJE record that points to a source
// with a title is the Origin of its files (ADR-0044).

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
  importNotes: (node: GedNode, owner: 'media_link', ownerId: number) => void;
}

export function mediaLinker({
  sql,
  lines,
  count,
  resolve,
  records,
  origins,
  importNotes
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
      title: string | null;
      order: number;
    },
    crop: MediaRef['crop'] | null
  ) {
    const res = sql.insertMediaLink.run({
      $media_id: link.mediaId,
      $scope_type: link.scope,
      $scope_id: link.scopeId,
      $object_order: link.objectOrder,
      $title: link.title,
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
    const { crop } = ref;
    const link = {
      mediaId,
      scope,
      scopeId,
      objectOrder: ref.objectOrder,
      title: ref.title,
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

  // The notes of an OBJE record are kept one time, with the first link to it.
  const noted = new Set<GedNode>();
  // A person has one Tag in a Photo, by "<media>:<person>".
  const tags = new Set<string>();

  function takeTag(mediaId: number, personId: number) {
    const key = `${mediaId}:${personId}`;
    if (tags.has(key)) return false;
    tags.add(key);
    return true;
  }

  // The notes of an OBJE go with its first stored file.
  function importMediaLinks(
    holder: GedNode,
    scope: MediaScope,
    scopeId: number
  ) {
    const objects = objectsOf(holder, records);
    for (const { link, files } of objects) markMediaLines(link, files);
    const firstLink = new Map<number, number>();
    for (const ref of primaryFirst(mediaRefsOf(holder, records))) {
      const { files } = objects[ref.object]!;
      const linkId = importMediaLink(ref, { scope, scopeId }, files);
      if (linkId !== null && !firstLink.has(ref.object)) {
        firstLink.set(ref.object, linkId);
      }
    }
    objects.forEach(({ files }, object) => {
      const linkId = firstLink.get(object);
      if (linkId === undefined || noted.has(files)) return;
      noted.add(files);
      importNotes(files, 'media_link', linkId);
    });
  }

  // The other lines of its record, a TITL or NOTE, have no place to go. A SOUR
  // is its Origin.
  function importUnlinkedPhotos(photos: UnlinkedPhoto[]) {
    for (const { record, files } of photos) {
      use(record);
      for (const { file, path, format } of files) {
        use(file);
        take(file, 'FORM');
        const storedPath = resolve(path);
        if (storedPath === null) continue;
        setOrigin(resolveMediaId(storedPath, path, format), record);
      }
    }
  }

  return { importMediaLinks, importUnlinkedPhotos };
}
