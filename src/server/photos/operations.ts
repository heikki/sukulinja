// The operations on the Photos of a dataset (shared/operations/photos). Its
// Photos and Tags answer them. There is also a route that adds a picture from
// disk, with a file from a form.

import { Refusal } from '@/server/common/operations';
import type { Handlers } from '@/server/common/operations';
import type { PHOTO_OPERATIONS } from '@/shared/operations/photos';

import type { PhotoFiles, PhotoRefused } from './files';
import type { OriginRefused, Origins } from './origins';
import type { Photos } from './photos';
import type { TagRefused, Tags } from './tags';
import type { MoveRefused, Timeline } from './timeline';
import type { TitleRefused, Titles } from './titles';

// Gives the answer, or throws a Refusal: 404 for missing data.
function done<T extends object>(
  result:
    T | TagRefused | PhotoRefused | OriginRefused | TitleRefused | MoveRefused
) {
  if (!('refused' in result)) return result;
  throw new Refusal(result.missing ? 404 : 400, result.refused);
}

export function photoOperations({
  photos,
  tags,
  origins,
  titles,
  timeline,
  photoFiles
}: {
  photos: Photos;
  tags: Tags;
  origins: Origins;
  titles: Titles;
  timeline: Timeline;
  photoFiles: PhotoFiles;
}): Handlers<typeof PHOTO_OPERATIONS> {
  return {
    photos: () => photos.all(),
    origins: () => photos.origins(),
    setOrigin: ({ photoIds, origin }) => done(origins.set(photoIds, origin)),
    describePhoto: ({ photoId, ...details }) =>
      done(titles.edit(photoId, details)),
    movePhoto({ photoId, before }) {
      const refused = timeline.move(photoId, before);
      if (refused !== null) done(refused);
      return photos.all();
    },
    async deletePhoto({ photoId }) {
      done(await photoFiles.remove(photoId));
    },
    tag: ({ photoId, personId, box }) => done(tags.tag(photoId, personId, box)),
    untag: ({ photoId, personId }) => done(tags.untag(photoId, personId)),
    relate: ({ photoId, personId }) => done(tags.relate(photoId, personId)),
    unrelate: ({ photoId, personId }) => done(tags.unrelate(photoId, personId)),
    choosePortrait: ({ photoId, personId }) =>
      done(tags.choosePortrait(photoId, personId))
  };
}

// It adds the picture as a Photo with no link, or finds the Photo of the same
// file. The result is null for any other path.
export async function routeAddPhoto(
  req: Request,
  photoFiles: PhotoFiles,
  rest: string
) {
  if (rest !== '/api/addPhoto') return null;
  if (req.method !== 'POST') {
    return new Response('method not allowed', { status: 405 });
  }
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File) || file.name === '') {
    return new Response('expected a file', { status: 400 });
  }
  const added = await photoFiles.add(
    file.name,
    new Uint8Array(await file.arrayBuffer())
  );
  return 'refused' in added
    ? new Response(added.refused, { status: added.missing ? 404 : 400 })
    : Response.json(added);
}
