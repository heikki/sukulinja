// The calls of the screens of a dataset to the app. Each operation of the
// dataset (common/operations) is a method by its name, and it takes the input
// of the operation. This file also has a few calls that are not operations.
// They are the addresses of Images and Photos, the add of a Photo, and the new
// scan of a Volume. `openDatasetApi` calls over HTTP. `memoryDatasetApi`
// (memory.ts) answers from values that a test gives.

import { OPERATIONS } from '@/common/operations';
import type { Operations } from '@/common/operations';
import type { AddedPhoto, Rescan } from '@/common/types';

import { asker, clientOf, settled } from './ask';
import type { ClientOf, FetchOptions } from './ask';

export { ApiError, NOT_RESPONDING } from './ask';
export type { FetchOptions } from './ask';

export type {
  BoxAt,
  EntryAt,
  EntryEdit,
  EntryTarget,
  InEntry,
  ConversionTarget
} from '@/common/operations';

// The calls of the screens other than the operations of the dataset. Each call
// to the app rejects with ApiError when it fails, and with the reason of the
// signal after `signal` aborts.
export interface DatasetFiles {
  // The new Astia scan of the Volume before the switch, and the data that the
  // switch leaves out. It is null when there is no new scan.
  volumeRescan: (
    volumeId: string,
    signal?: AbortSignal
  ) => Promise<Rescan | null>;
  // An Image as the app serves and caches it. A new `retry` makes a failed load
  // ask again.
  imageUrl: (volumeId: string, n: number, retry: number) => string;
  // The 250px Astia thumbnail of an Image.
  thumbUrl: (volumeId: string, n: number) => string;
  // The file of a Photo, as the dataset stores it.
  mediaUrl: (storedPath: string) => string;
  // The thumbnail of a Photo, for a tile. It is a few hundred pixels wide.
  photoThumbUrl: (storedPath: string) => string;
  // Adds a picture from disk as a Photo with no link. It answers with the
  // Photo, or with the existing Photo of the same file. The app refuses a file
  // that is not a picture.
  addPhoto: (file: File) => Promise<AddedPhoto>;
}

export type DatasetApi = ClientOf<Operations> & DatasetFiles;

// The number of switches to a new scan for each Volume while the app is open,
// for every dataset. The URL of an Image has this number. The webview keeps its
// images by URL only, and a new scan puts another photograph at the same
// number.
const switches = new Map<string, number>();

// The API of the dataset `slug`, over HTTP.
export function openDatasetApi(
  slug: string,
  {
    fetch: send = async (req) => await fetch(req),
    origin = ''
  }: FetchOptions = {}
): DatasetApi {
  const dataset = `${origin}/d/${slug}`;
  const astia = `${origin}/astia/volumes`;

  // The Image of the Volume by number, in the current filming.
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
    }
  };
}
