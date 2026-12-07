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
// Box is a related person (ADR-0046). A new or removed related person is also
// a Change. A Tag there of a related person here gives the link here the Box,
// as a Tag by hand does.
//
// The Photo here also gets the Origin of its twin, by the title of the source
// (ADR-0044), the title and description of its twin (ADR-0045), and its date
// and place (ADR-0047). The change of an Origin or a detail is a Change, as by
// hand. The Photos here get the order of the Timeline there. A move on the
// Timeline is no Change.

import { copyFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

import {
  createPhotos,
  LINK_FIELDS,
  openOrigins,
  openTimeline,
  openTitles,
  photoName,
  photoRecords
} from '@/server/photos';
import type { PhotoDetails, PhotoRecords } from '@/server/photos';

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

interface PhotoHere extends PhotoDetails {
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
  const timeline = openTimeline(run.db);
  const titles = openTitles(run.db, photos, timeline, run.changed);
  const twins = new Set(run.twins.persons.values());

  function told(photo: PhotoHere, personId: number, what: TagWhat) {
    run.changed({
      on: { personId, photoId: photo.id },
      what: tagChange(what, photo.name)
    });
  }

  // `tagged` tells that the person also has a Tag on the Photo. Then the link
  // makes no new related person.
  function added(photo: PhotoHere, link: LinkData, tagged: boolean) {
    records.link(photo.id, link.person, link);
    if (hasBox(link)) {
      report.tags.added += 1;
      told(photo, link.person, 'tag');
    } else {
      report.photos.links += 1;
      if (!tagged) told(photo, link.person, 'relate');
    }
  }

  function edited(photo: PhotoHere, had: LinkData, link: LinkData) {
    if (!differs(had, link, LINK_FIELDS)) return;
    records.relink(had.id, link);
    if (!hasBox(had) && hasBox(link)) {
      report.tags.added += 1;
      told(photo, link.person, 'tag');
    } else if (hasBox(link)) {
      report.tags.changed += 1;
      if (differs(had, link, BOX)) told(photo, link.person, 'moved');
      else if (link.sort_order === 0) told(photo, link.person, 'portrait');
    } else report.photos.links += 1;
  }

  // `stays` tells that the person keeps a link on the Photo. Then the removal
  // of a link without a Box removes no related person.
  function removed(photo: PhotoHere, link: LinkData, stays: boolean) {
    records.unlink(link.id);
    if (hasBox(link)) {
      report.tags.removed += 1;
      told(photo, link.person, 'untag');
    } else {
      report.photos.links += 1;
      if (!stays) told(photo, link.person, 'unrelate');
    }
  }

  return {
    records,
    twins,
    origin(photo: PhotoHere, there: string | null) {
      if (photo.origin === there) return;
      origins.set([photo.id], there);
      report.photos.origins += 1;
    },
    details(photo: PhotoHere, there: PhotoDetails) {
      const { title, description, date, place } = there;
      if (
        photo.title === title &&
        photo.description === description &&
        photo.date === date &&
        photo.place === place
      ) {
        return;
      }
      // The sync writes the whole Timeline at its end (order).
      const details = { title, description, date, place };
      titles.describe(photo.id, details, { keepPlace: true });
      report.photos.titles += 1;
    },
    // Gives the Photos here the order of the Timeline there. The Photos that
    // are only here come last. They are not pictures, because the sync removes
    // the other Photos.
    order(ids: number[]) {
      const kept = new Set(ids);
      const rest = timeline
        .order()
        .map((o) => o.id)
        .filter((id) => !kept.has(id));
      timeline.write([...ids, ...rest]);
    },
    // Only the links of twins count here. A person with no twin keeps their
    // links, because the people part of the sync decides about that person.
    links(photo: PhotoHere, there: LinkData[]) {
      const here = byKey(photo.links.filter((l) => twins.has(l.person)));
      const wanted = byKey(there).first;
      tagRelated(here.first, wanted);
      const kept = new Set([...wanted.values()].map((l) => l.person));
      for (const link of wanted.values()) {
        const had = here.first.get(keyOf(link));
        here.first.delete(keyOf(link));
        const tagged = wanted.has(`${link.person}:tag`);
        if (had === undefined) added(photo, link, tagged);
        else edited(photo, had, link);
      }
      // A person tells one removal. A removed Tag tells it before a link.
      const gone = [...here.first.values(), ...here.extra].toSorted(
        (a, b) => Number(hasBox(b)) - Number(hasBox(a))
      );
      for (const l of gone) {
        removed(photo, l, kept.has(l.person));
        kept.add(l.person);
      }
    }
  };
}

// A related person here with a Tag there, and with no link without a Box
// there: their link here becomes the Tag.
function tagRelated(here: Map<string, LinkData>, there: Map<string, LinkData>) {
  for (const [key, link] of there) {
    const plain = `${link.person}:link`;
    const had = here.get(plain);
    const tags = hasBox(link) && !here.has(key) && !there.has(plain);
    if (!tags || had === undefined) continue;
    here.delete(plain);
    here.set(key, had);
  }
}

type TagWhat = 'tag' | 'moved' | 'untag' | 'portrait' | 'relate' | 'unrelate';

function tagChange(what: TagWhat, photo: string) {
  if (what === 'tag' || what === 'moved') {
    return { kind: 'tag' as const, photo, moved: what === 'moved' };
  }
  return { kind: what, photo };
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
      const { id, origin, links, title, description, date, place } = had;
      return { id, name, origin, links, title, description, date, place };
    }
    report.photos.added += 1;
    const id = write.records.add(p);
    return {
      id,
      name,
      origin: null,
      links: [],
      title: null,
      description: null,
      date: null,
      place: null
    };
  }
  const order: Array<{ id: number; timeline: number }> = [];
  for (const p of there) {
    const photo = photoHere(p);
    write.links(photo, linksHere(run, p.links));
    write.origin(photo, p.origin);
    write.details(photo, p);
    order.push({ id: photo.id, timeline: p.timeline });
  }
  for (const p of here.values()) removePhoto(run, write, p);
  write.order(order.sort((a, b) => a.timeline - b.timeline).map((o) => o.id));
}
