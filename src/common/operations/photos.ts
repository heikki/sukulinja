// An add from disk sends a file, not JSON. Thus it has its own route: POST
// /d/<slug>/api/addPhoto, a form with `file`.

import type { Box, PhotoRow } from '@/common/types';

import { asksNothing, writes } from './operation';
import { boxOf, isId } from './read';

interface InPhoto {
  photoId: number;
  personId: number;
}

function inPhotoOf(photoId: unknown, personId: unknown): InPhoto | null {
  return isId(photoId) && isId(personId) ? { photoId, personId } : null;
}

export const PHOTO_OPERATIONS = {
  // Photos with no links and no Tags come first. The others follow in the order
  // of the import.
  photos: asksNothing<PhotoRow[]>('Photos'),

  deletePhoto: writes<{ photoId: number }, undefined>(
    'Deleting the photo',
    '{ photoId }',
    ({ photoId }) => (isId(photoId) ? { photoId } : null),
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

  // The answer is the changed Photo.
  choosePortrait: writes<InPhoto, PhotoRow>(
    'Choosing the portrait',
    '{ photoId, personId }',
    ({ photoId, personId }) => inPhotoOf(photoId, personId),
    ['cards', 'person', 'photos']
  )
};
