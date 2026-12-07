// The Photos of a sync, and the links of people on them. A Photo is the same
// Photo in both datasets when it has the same file, because the content of a
// file gives its name. The sync gives each Photo here the links of its twin
// there, through the twins of the people. A Photo here that is not there goes,
// but its file stays in the media folder. The backup of a sync holds only the
// database, so the file is the way back. The sync does not bring the links of
// a family, a Fact or a Citation to a Photo.
//
// A link with a Box is a Tag (ADR-0020). A new, moved or removed Tag is a
// Change on the person, and so is a new portrait, as by hand. A link without a
// Box comes from an import. The app has no Change for it, so the sync counts
// it in the report only.
//
// The Photo here also gets the Origin of its twin, by the title of the source
// (ADR-0044), and the title and description of its twin (ADR-0045). The change
// of an Origin or a text is a Change, as by hand.

import { copyFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

import {
  createPhotos,
  LINK_FIELDS,
  openOrigins,
  openTitles,
  photoName,
  photoRecords
} from '@/server/photos';
import type { PhotoRecords, PhotoTexts } from '@/server/photos';

import { readPhotos } from './read';
import type { LinkData, PhotoData } from './read';
import type { Run } from './run';

// Copies the files of the Photos there that the media folder here lacks. Run
// it before the sync, because the sync runs in a transaction and a copy waits.
// The result is the Photos with a file in neither folder.
export async function copyPhotoFiles(
  photos: PhotoData[],
  from: string,
  to: string
) {
  await mkdir(to, { recursive: true });
  const missing: PhotoData[] = [];
  for (const p of photos) {
    const target = join(to, p.file_path);
    // eslint-disable-next-line no-await-in-loop -- one file at a time keeps the disk calm
    if (await Bun.file(target).exists()) continue;
    const source = join(from, p.file_path);
    // eslint-disable-next-line no-await-in-loop -- as above
    if (await Bun.file(source).exists()) await copyFile(source, target);
    else missing.push(p);
  }
  return missing;
}

function hasBox(link: { crop_top: unknown }) {
  return link.crop_top !== null;
}

// A person has one link with a Box and one link without on a Photo, at most.
function keyOf(link: LinkData) {
  return `${link.person}:${hasBox(link) ? 'tag' : 'link'}`;
}

const BOX = ['crop_top', 'crop_left', 'crop_width', 'crop_height'] as const;

function differs(a: LinkData, b: LinkData, fields: readonly string[]) {
  return fields.some((k) => a[k as keyof LinkData] !== b[k as keyof LinkData]);
}

// One link for each key, the first. The other links of a key are extra.
function byKey(links: LinkData[]) {
  const first = new Map<string, LinkData>();
  const extra: LinkData[] = [];
  for (const l of links) {
    if (first.has(keyOf(l))) extra.push(l);
    else first.set(keyOf(l), l);
  }
  return { first, extra };
}

interface PhotoHere extends PhotoTexts {
  id: number;
  name: string;
  origin: string | null;
  links: LinkData[];
}

function photoSync(run: Run) {
  const { report } = run;
  const records = photoRecords(run.db, run.changed);
  const photos = createPhotos(run.db);
  const origins = openOrigins(run.db, photos, run.changed);
  const titles = openTitles(run.db, photos, run.changed);
  const twins = new Set(run.twins.persons.values());

  function told(photo: PhotoHere, personId: number, what: TagWhat) {
    run.changed({
      on: { personId, photoId: photo.id },
      what: tagChange(what, photo.name)
    });
  }

  function added(photo: PhotoHere, link: LinkData) {
    records.link(photo.id, link.person, link);
    if (hasBox(link)) {
      report.tags.added += 1;
      told(photo, link.person, 'tag');
    } else report.photos.links += 1;
  }

  function edited(photo: PhotoHere, had: LinkData, link: LinkData) {
    if (!differs(had, link, LINK_FIELDS)) return;
    records.relink(had.id, link);
    if (hasBox(link)) {
      report.tags.changed += 1;
      if (differs(had, link, BOX)) told(photo, link.person, 'moved');
      else if (link.sort_order === 0) told(photo, link.person, 'portrait');
    } else report.photos.links += 1;
  }

  function removed(photo: PhotoHere, link: LinkData) {
    records.unlink(link.id);
    if (hasBox(link)) {
      report.tags.removed += 1;
      told(photo, link.person, 'untag');
    } else report.photos.links += 1;
  }

  return {
    records,
    twins,
    origin(photo: PhotoHere, there: string | null) {
      if (photo.origin === there) return;
      origins.set([photo.id], there);
      report.photos.origins += 1;
    },
    texts(photo: PhotoHere, there: PhotoTexts) {
      if (
        photo.title === there.title &&
        photo.description === there.description
      ) {
        return;
      }
      titles.describe(photo.id, there);
      report.photos.titles += 1;
    },
    // Only the links of twins count here. A person with no twin keeps their
    // links, because the people part of the sync decides about that person.
    links(photo: PhotoHere, there: LinkData[]) {
      const here = byKey(photo.links.filter((l) => twins.has(l.person)));
      for (const link of byKey(there).first.values()) {
        const had = here.first.get(keyOf(link));
        here.first.delete(keyOf(link));
        if (had === undefined) added(photo, link);
        else edited(photo, had, link);
      }
      for (const l of [...here.first.values(), ...here.extra]) {
        removed(photo, l);
      }
    }
  };
}

type TagWhat = 'tag' | 'moved' | 'untag' | 'portrait';

function tagChange(what: TagWhat, photo: string) {
  if (what === 'untag' || what === 'portrait') return { kind: what, photo };
  return { kind: 'tag' as const, photo, moved: what === 'moved' };
}

// The links of the Photo there, on the twins here. A link of a person with no
// twin is left out.
function linksHere(run: Run, links: LinkData[]) {
  return links.flatMap((l) => {
    const person = run.twins.persons.get(l.person);
    return person === undefined ? [] : [{ ...l, person }];
  });
}

function removePhoto(
  run: Run,
  write: { records: PhotoRecords; twins: Set<number> },
  p: PhotoData
) {
  const { report } = run;
  const name = photoName(p);
  // A person with no twin keeps the Photo, for the same reason as their links.
  if (p.links.some((l) => !write.twins.has(l.person))) {
    report.skipped.push(`${name}: on a person who is not there`);
    return;
  }
  const people = new Set(p.links.map((l) => l.person)).size;
  write.records.remove(p.id, p, people);
  report.photos.removed += 1;
}

export function syncPhotos(run: Run, there: PhotoData[]) {
  const { report } = run;
  const write = photoSync(run);
  const here = new Map(readPhotos(run.db).map((p) => [p.file_path, p]));
  function photoHere(p: PhotoData): PhotoHere {
    const name = photoName(p);
    const had = here.get(p.file_path);
    here.delete(p.file_path);
    if (had !== undefined) {
      const { id, origin, links, title, description } = had;
      return { id, name, origin, links, title, description };
    }
    report.photos.added += 1;
    const id = write.records.add(p);
    return {
      id,
      name,
      origin: null,
      links: [],
      title: null,
      description: null
    };
  }
  for (const p of there) {
    const photo = photoHere(p);
    write.links(photo, linksHere(run, p.links));
    write.origin(photo, p.origin);
    write.texts(photo, p);
  }
  for (const p of here.values()) removePhoto(run, write, p);
}
