// Each operation of the dataset (shared/operations) is a method by its name,
// and it takes the input of the operation. This file also has a few calls that
// are not operations. They are the addresses of Images and Photos, the size of
// a media file, the add of a Photo, the comparison of a new version of a Photo, and the new scan of a
// Volume. `openDatasetApi` calls over HTTP.
// `memoryDatasetApi` (memory.ts) answers from values that a test gives.

import { OPERATIONS } from '@/shared/operations';
import type { Operations } from '@/shared/operations';
import type { AddedPhoto, PhotoMatch, Rescan } from '@/shared/types';

import { asker, clientOf, settled } from './ask';
import type { ClientOf, FetchOptions } from './ask';
export type { InEntry } from '@/shared/types';

export { ApiError, NOT_RESPONDING } from './ask';
export type { FetchOptions } from './ask';

export type {
  BoxAt,
  EntryAt,
  EntryEdit,
  EntryPlacing,
  EntryTarget,
  ConversionTarget
} from '@/shared/operations';

// Each call to the app rejects with ApiError when it fails, and with the reason
// of the signal after `signal` aborts.
interface DatasetFiles {
  // It is null when there is no new scan.
  volumeRescan: (
    volumeId: string,
    signal?: AbortSignal
  ) => Promise<Rescan | null>;
  // A new `retry` makes a failed load ask again.
  imageUrl: (volumeId: string, n: number, retry: number) => string;
  // The 250px Astia thumbnail of an Image.
  thumbUrl: (volumeId: string, n: number) => string;
  mediaUrl: (storedPath: string) => string;
  // The size of a media file in bytes, or null when the app does not tell it.
  mediaBytes: (storedPath: string) => Promise<number | null>;
  // The thumbnail of a Photo, for a tile. It is a few hundred pixels wide.
  photoThumbUrl: (storedPath: string) => string;
  // It answers with the Photo, or with the existing Photo of the same file. The
  // app refuses a file that is not a picture.
  addPhoto: (file: File) => Promise<AddedPhoto>;
  // Stores the file as a new version of the Photo, and compares the two
  // (ADR-0048). The Photo does not change until replacePhoto.
  matchPhoto: (photoId: number, file: File) => Promise<PhotoMatch>;
}

export type DatasetApi = ClientOf<Operations> & DatasetFiles;

// The number of switches to a new scan for each Volume while the app is open,
// for every dataset. The URL of an Image has this number. The webview keeps its
// images by URL only, and a new scan puts another photograph at the same
// number.
const switches = new Map<string, number>();

export function openDatasetApi(
  slug: string,
  {
    fetch: send = async (req) => await fetch(req),
    origin = ''
  }: FetchOptions = {}
): DatasetApi {
  const dataset = `${origin}/d/${slug}`;
  const astia = `${origin}/astia/volumes`;

  function imageAt(volumeId: string, n: number, query: Record<string, string>) {
    const filming = switches.get(volumeId);
    const params = new URLSearchParams({
      ...query,
      ...(filming === undefined ? {} : { filming: `${filming}` })
    }).toString();
    const url = `${astia}/${volumeId}/images/${n}`;
    return params === '' ? url : `${url}?${params}`;
  }

  const ask = asker(send);
  const client = clientOf(OPERATIONS, send, `${dataset}/api`);

  return {
    ...client,

    // This belongs to Astia, not to the dataset. Every dataset shares it.
    async volumeRescan(volumeId, signal) {
      return await settled(signal, async () => {
        const url = `${astia}/${volumeId}/rescan`;
        const res = await ask("the Volume's re-scan", url, { signal });
        return ((await res.json()) as { rescan: Rescan | null }).rescan;
      });
    },

    // The address of an Image names its filming, so a switch changes the
    // address of every Image.
    async switchFilming(at, signal) {
      const urls = await client.switchFilming(at, signal);
      const { volumeId } = at;
      switches.set(volumeId, (switches.get(volumeId) ?? 0) + 1);
      return urls;
    },

    imageUrl(volumeId, n, retry) {
      return imageAt(volumeId, n, retry === 0 ? {} : { retry: `${retry}` });
    },

    thumbUrl: (volumeId, n) => imageAt(volumeId, n, { size: 'thumb' }),

    mediaUrl: (storedPath) => `${dataset}/media/${storedPath}`,

    // A HEAD request gives the length of the file, with no content.
    async mediaBytes(storedPath) {
      const url = `${dataset}/media/${storedPath}`;
      const res = await ask('The file size', url, { method: 'HEAD' });
      const length = Number(res.headers.get('content-length') ?? '');
      return Number.isInteger(length) && length > 0 ? length : null;
    },

    photoThumbUrl: (storedPath) => `${dataset}/thumbs/${storedPath}`,

    // The file goes as a form, not as the JSON of an operation.
    async addPhoto(file) {
      const body = new FormData();
      body.append('file', file);
      const res = await ask(`Adding ${file.name}`, `${dataset}/api/addPhoto`, {
        method: 'POST',
        body
      });
      return (await res.json()) as AddedPhoto;
    },

    async matchPhoto(photoId, file) {
      const body = new FormData();
      body.append('photoId', String(photoId));
      body.append('file', file);
      const res = await ask(
        `Comparing ${file.name}`,
        `${dataset}/api/matchPhoto`,
        { method: 'POST', body }
      );
      return (await res.json()) as PhotoMatch;
    }
  };
}
