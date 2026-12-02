// An add from disk sends a file, not JSON. Thus it has its own route: POST
// /d/<slug>/api/addPhoto, a form with `file`.

import type { Box, PhotoRow } from '@/common/types';

import { answers, asksNothing } from './operation';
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

  deletePhoto: answers<{ photoId: number }, undefined>(
    'Deleting the photo',
    '{ photoId }',
    ({ photoId }) => (isId(photoId) ? { photoId } : null)
  ),

  // The answer is the changed Photo.
  tag: answers<InPhoto & { box: Box }, PhotoRow>(
    'Saving the Tag',
    '{ photoId, personId, box }',
    ({ photoId, personId, box }) => {
      const at = inPhotoOf(photoId, personId);
      const read = boxOf(box);
      return at === null || read === null ? null : { ...at, box: read };
    }
  ),

  // The answer is the changed Photo.
  untag: answers<InPhoto, PhotoRow>(
    'Taking back the Tag',
    '{ photoId, personId }',
    ({ photoId, personId }) => inPhotoOf(photoId, personId)
  ),

  // The answer is the changed Photo.
  choosePortrait: answers<InPhoto, PhotoRow>(
    'Choosing the portrait',
    '{ photoId, personId }',
    ({ photoId, personId }) => inPhotoOf(photoId, personId)
  )
};
