// An add from disk sends a file, not JSON. Thus it has its own route: POST
// /d/<slug>/api/addPhoto, a form with `file`. The comparison of a new version
// with a Photo also sends a file: POST /d/<slug>/api/matchPhoto, a form with
// `photoId` and `file`. Its answer is a PhotoMatch (ADR-0048).

import type { Box, PhotoFit, PhotoRow } from '@/shared/types';

import { asksNothing, writes } from './operation';
import { boxOf, fieldsOf, isId, isName, listOf, optionalString } from './read';

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function fitOf(value: unknown): PhotoFit | null {
  const f = fieldsOf(value);
  if (f === null) return null;
  const { turn, scale, x, y } = f;
  if (turn !== 0 && turn !== 1 && turn !== 2 && turn !== 3) return null;
  if (!isFiniteNumber(scale) || scale <= 0) return null;
  return isFiniteNumber(x) && isFiniteNumber(y) ? { turn, scale, x, y } : null;
}

interface InPhoto {
  photoId: number;
  personId: number;
}

function inPhotoOf(photoId: unknown, personId: unknown): InPhoto | null {
  return isId(photoId) && isId(personId) ? { photoId, personId } : null;
}

// One line of text, with its spaces made single, or null for none.
function lineOf(text: string | null) {
  const line = text?.replaceAll(/\s+/gu, ' ').trim() ?? '';
  return line === '' ? null : line;
}

// The text with no spaces at its ends, or null for none.
function keptText(text: string | null) {
  const kept = text?.trim() ?? '';
  return kept === '' ? null : kept;
}

export const PHOTO_OPERATIONS = {
  // Each Photo, in the order of the Timeline (ADR-0047).
  photos: asksNothing<PhotoRow[]>('Photos'),

  // The titles of the sources that some Photo came from, in alphabetic order
  // (ADR-0044).
  origins: asksNothing<string[]>('Origins'),

  // Gives each Photo the Origin with this title. A new title makes a new
  // source. An empty title or null takes the Origin away. The answer is the
  // changed Photos.
  setOrigin: writes<{ photoIds: number[]; origin: string | null }, PhotoRow[]>(
    'Saving the origin',
    '{ photoIds: [id, ...], origin: "title" | null }',
    ({ photoIds, origin }) => {
      const ids = listOf(photoIds, (v) => (isId(v) ? v : null));
      const title = optionalString(origin);
      if (ids === null || ids.length === 0 || title === undefined) return null;
      const trimmed = title?.trim() ?? '';
      return { photoIds: ids, origin: trimmed === '' ? null : trimmed };
    },
    ['person', 'photos']
  ),

  // Gives the Photo its title and description (ADR-0045), and its date and
  // place (ADR-0047). An empty text or null clears it. The title is one line.
  // The date has the form that the app shows, for example "n. 1937". A new
  // date can move the Photo on the Timeline. The answer is the changed Photo.
  // A Reminder on the Photo shows its title, so the Reminders change too.
  describePhoto: writes<
    {
      photoId: number;
      title: string | null;
      description: string | null;
      date: string;
      place: string | null;
    },
    PhotoRow
  >(
    'Saving the details',
    '{ photoId, title: "text" | null, description: "text" | null, date: "n. 1937" | "", place: "text" | null }',
    ({ photoId, title, description, date, place }) => {
      const t = optionalString(title);
      const d = optionalString(description);
      const p = optionalString(place);
      if (!isId(photoId) || t === undefined || d === undefined) return null;
      if (p === undefined || typeof date !== 'string') return null;
      return {
        photoId,
        title: lineOf(t),
        description: keptText(d),
        date,
        place: lineOf(p)
      };
    },
    ['person', 'photos', 'reminders']
  ),

  // Moves the Photo on the Timeline, before another Photo, or last for null. A
  // dated Photo cannot go past a Photo with a date that does not overlap its
  // date. The answer is each Photo in the new order.
  movePhoto: writes<{ photoId: number; before: number | null }, PhotoRow[]>(
    'Moving the photo',
    '{ photoId, before: id | null }',
    ({ photoId, before }) =>
      isId(photoId) && (before === null || isId(before))
        ? { photoId, before }
        : null,
    ['person', 'photos']
  ),

  // The Reminders of the Photo go with it.
  deletePhoto: writes<{ photoId: number }, undefined>(
    'Deleting the photo',
    '{ photoId }',
    ({ photoId }) => (isId(photoId) ? { photoId } : null),
    ['cards', 'person', 'photos', 'reminders']
  ),

  // Gives the Photo the new version at `path` in the media folder, which the
  // matchPhoto route stored (ADR-0048). `name` is the name of the file on disk.
  // The fit moves each Box of the Photo onto the new version. A Box that
  // falls outside goes, so its person becomes a related person. The old file
  // stays in the media folder. The answer is the changed Photo.
  replacePhoto: writes<
    { photoId: number; path: string; name: string; fit: PhotoFit },
    PhotoRow
  >(
    'Replacing the photo',
    '{ photoId, path, name, fit: { turn, scale, x, y } }',
    ({ photoId, path, name, fit }) => {
      const read = fitOf(fit);
      if (!isId(photoId) || !isName(path) || !isName(name) || read === null) {
        return null;
      }
      return { photoId, path, name, fit: read };
    },
    ['cards', 'person', 'photos']
  ),

  // The answer is the changed Photo.
  tag: writes<InPhoto & { box: Box }, PhotoRow>(
    'Saving the Tag',
    '{ photoId, personId, box }',
    ({ photoId, personId, box }) => {
      const at = inPhotoOf(photoId, personId);
      const read = boxOf(box);
      return at === null || read === null ? null : { ...at, box: read };
    },
    ['cards', 'person', 'photos']
  ),

  // The answer is the changed Photo.
  untag: writes<InPhoto, PhotoRow>(
    'Taking back the Tag',
    '{ photoId, personId }',
    ({ photoId, personId }) => inPhotoOf(photoId, personId),
    ['cards', 'person', 'photos']
  ),

  // Links a related person to the Photo with no Box (ADR-0046). The answer is
  // the changed Photo.
  relate: writes<InPhoto, PhotoRow>(
    'Adding the related person',
    '{ photoId, personId }',
    ({ photoId, personId }) => inPhotoOf(photoId, personId),
    ['cards', 'person', 'photos']
  ),

  // Removes the link of a related person. The answer is the changed Photo.
  unrelate: writes<InPhoto, PhotoRow>(
    'Removing the related person',
    '{ photoId, personId }',
    ({ photoId, personId }) => inPhotoOf(photoId, personId),
    ['cards', 'person', 'photos']
  ),

  // The answer is the changed Photo.
  choosePortrait: writes<InPhoto, PhotoRow>(
    'Choosing the portrait',
    '{ photoId, personId }',
    ({ photoId, personId }) => inPhotoOf(photoId, personId),
    ['cards', 'person', 'photos']
  )
};
