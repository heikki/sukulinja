// The Photos of a sync, and the links of people on them. A Photo is the same
// Photo in both datasets when it has the same file, because the content of a
// file gives its name. The sync gives each Photo here the links of its twin
// there, through the twins of the people. A Photo here that is not there goes,
// but its file stays in the media folder. The backup of a sync holds only the
// database, so the file is the way back. The sync does not bring the links of
// a family, a Fact or a Citation to a Photo.
//
// A link with a Box is a Tag (ADR-0020). A link without a Box is a related
// person (ADR-0046). The Photo links module writes the links of each person
// and tells their Change, as for a Tag by hand. A Tag there of a related
// person here gives the link here the Box, as a Tag by hand does.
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
  photoLinks,
  photoName,
  photoRecords
} from '@/server/photos';
import type { LinkWrites, PhotoDetails, PhotoRecords } from '@/server/photos';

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

  const people = photoLinks(run.db, run.changed);

  function added(w: LinkWrites, link: LinkData) {
    w.link(link);
    if (hasBox(link)) report.tags.added += 1;
    else report.photos.links += 1;
  }

  function edited(w: LinkWrites, had: LinkData, link: LinkData) {
    if (!differs(had, link, LINK_FIELDS)) return;
    w.relink(had.id, link);
    if (!hasBox(had) && hasBox(link)) report.tags.added += 1;
    else if (hasBox(link)) report.tags.changed += 1;
    else report.photos.links += 1;
  }

  function removed(w: LinkWrites, link: LinkData) {
    w.unlink(link.id);
    if (hasBox(link)) report.tags.removed += 1;
    else report.photos.links += 1;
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
      const gone = [...here.extra];
      const persons = new Set<number>();
      for (const l of [...wanted.values(), ...here.first.values(), ...gone]) {
        persons.add(l.person);
      }
      for (const person of persons) {
        people.change(photo, person, (w) => {
          for (const link of wanted.values()) {
            if (link.person !== person) continue;
            const had = here.first.get(keyOf(link));
            here.first.delete(keyOf(link));
            if (had === undefined) added(w, link);
            else edited(w, had, link);
          }
          for (const l of [...here.first.values(), ...gone]) {
            if (l.person === person) removed(w, l);
          }
        });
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
