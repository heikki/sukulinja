// What a dataset's screens ask the app. Each of the dataset's operations
// (common/operations) is a method by its name, and it takes the
// operation's input. A few things that aren't operations are written here
// by hand. They are the addresses of Images and Photos, adding a Photo,
// and a Volume's re-scan. `openDatasetApi` asks over HTTP.
// `memoryDatasetApi` (memory.ts) answers from values a test gives.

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

// What the screens ask besides the dataset's operations. Each call that
// asks the app rejects with ApiError when it fails, and with the signal's
// reason once `signal` aborts.
export interface DatasetFiles {
  // Astia's re-scan of the Volume not yet switched to, and what switching
  // leaves out. It is null when there's none.
  volumeRescan: (
    volumeId: string,
    signal?: AbortSignal
  ) => Promise<Rescan | null>;
  // An Image as the app serves and caches it. A new `retry` makes a failed
  // load ask again.
  imageUrl: (volumeId: string, n: number, retry: number) => string;
  // Astia's 250px thumbnail of an Image.
  thumbUrl: (volumeId: string, n: number) => string;
  // A Photo's file, as the dataset stores it.
  mediaUrl: (storedPath: string) => string;
  // A Photo's thumbnail, for a tile. It is a few hundred pixels across.
  photoThumbUrl: (storedPath: string) => string;
  // Adds a picture from disk as a Photo linked to no one. It answers with
  // the Photo, or with the one the dataset has of the same file. A file
  // that isn't a picture is refused.
  addPhoto: (file: File) => Promise<AddedPhoto>;
}

export type DatasetApi = ClientOf<Operations> & DatasetFiles;

// How many times each Volume was switched to a re-scan while the app is
// open, for every dataset: an Image's URL carries it, as the webview keeps
// what it showed by URL alone, and a re-scan puts another photograph at
// the same number.
const switches = new Map<string, number>();

// The dataset `slug`, over HTTP.
export function openDatasetApi(
  slug: string,
  {
    fetch: send = async (req) => await fetch(req),
    origin = ''
  }: FetchOptions = {}
): DatasetApi {
  const dataset = `${origin}/d/${slug}`;
  const astia = `${origin}/astia/volumes`;

  // The Volume's Image by number, as the filming it's on now has it.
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

    // Astia's, not the dataset's: shared by every dataset.
    async volumeRescan(volumeId, signal) {
      return await settled(signal, async () => {
        const url = `${astia}/${volumeId}/rescan`;
        const res = await ask("the Volume's re-scan", url, { signal });
        return ((await res.json()) as { rescan: Rescan | null }).rescan;
      });
    },

    // An Image's address names the filming it is on, so switching changes
    // every Image's address.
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

    // The file goes as a form, not as an operation's JSON.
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
