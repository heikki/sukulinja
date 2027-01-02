// The operations on the Photos of a dataset (shared/operations/photos). Its
// Photos and Tags answer them. There is also a route that adds a picture from
// disk, with a file from a form.

import { Refusal } from '@/server/common/operations';
import type { Handlers } from '@/server/common/operations';
import type { PHOTO_OPERATIONS } from '@/shared/operations/photos';

import type { PhotoFiles } from './files';
import type { OriginRefused, Origins } from './origins';
import type { Photos } from './photos';
import type { PhotoRefused } from './picture-files';
import type { TagRefused, Tags } from './tags';
import type { MoveRefused, Timeline } from './timeline';
import type { TitleRefused, Titles } from './titles';
import type { PhotoVersions } from './versions';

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
  photoFiles,
  photoVersions
}: {
  photos: Photos;
  tags: Tags;
  origins: Origins;
  titles: Titles;
  timeline: Timeline;
  photoFiles: PhotoFiles;
  photoVersions: PhotoVersions;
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
    replacePhoto: async ({ photoId, ...version }) =>
      done(await photoVersions.replace(photoId, version)),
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

// It stores the new version of the Photo and compares it with the Photo
// (ADR-0048). The Photo does not change. The result is null for any other
// path.
export async function routeMatchPhoto(
  req: Request,
  photoVersions: PhotoVersions,
  rest: string
) {
  if (rest !== '/api/matchPhoto') return null;
  if (req.method !== 'POST') {
    return new Response('method not allowed', { status: 405 });
  }
  const form = await versionForm(req);
  if (form instanceof Response) return form;
  const found = await photoVersions.match(
    form.photoId,
    form.file.name,
    new Uint8Array(await form.file.arrayBuffer())
  );
  return 'refused' in found
    ? new Response(found.refused, { status: found.missing ? 404 : 400 })
    : Response.json(found);
}

// The Photo and the file of the form, or the response to a wrong form.
async function versionForm(req: Request) {
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  const photoId = Number(form?.get('photoId'));
  if (!(file instanceof File) || file.name === '') {
    return new Response('expected a file', { status: 400 });
  }
  if (!Number.isInteger(photoId) || photoId <= 0) {
    return new Response('expected a photoId', { status: 400 });
  }
  return { file, photoId };
}
