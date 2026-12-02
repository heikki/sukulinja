// Handles a new Astia scan of a pinned Volume. The pins on the replaced filming
// are stale, and a switch to the new filming leaves them out. The Scan viewer
// asks about the Volume that it shows. It switches when the person tells it to.

import type { Rescan, StalePin } from '@/common/types';

import { sameIds, viewerUrls } from '../../astia/astia';
import type { Astia } from '../../astia/astia';
import type { StorageImages } from '../../storage';
import { split } from '../../volume-facts';
import type { Filming, LocalPins, Pins } from '../../volume-facts';
import { recordIdKey, recordKey } from '../record';

// The kept pins: the pins of the data folder in its file, and the pins in the
// Conversions of each dataset.
export type KeptPins = LocalPins[];

// One pin on an Image of a Volume, and its report when it is stale.
interface Entry {
  volumeId: string;
  title: string | null;
  image: number;
  fileId?: string;
  about: Omit<StalePin, 'image'>;
}

function on(pin: { image: number; fileId?: string }) {
  return { image: pin.image, fileId: pin.fileId };
}

function provenance(pin: { by?: string }) {
  return pin.by === 'vision' ? ('vision' as const) : ('hand' as const);
}

function onImage<T extends { image?: number }>(
  pin: T
): pin is T & { image: number } {
  return pin.image !== undefined;
}

function volumeEntries(volumes: Pins['volumes']) {
  return Object.entries(volumes).flatMap(([volumeId, v]): Entry[] => {
    const title = v.title ?? null;
    const pages = v.pages.map((pin) => ({
      volumeId,
      title,
      ...on(pin),
      about: {
        kind: 'page' as const,
        by: provenance(pin),
        pages: pin.pages
      }
    }));
    const records = (v.records ?? []).map((pin) => ({
      volumeId,
      title,
      ...on(pin),
      about: {
        kind: 'record' as const,
        by: provenance(pin),
        record: pin.record,
        recordKey: recordIdKey(pin.record)
      }
    }));
    return [...pages, ...records];
  });
}

function localEntries(local: LocalPins): Entry[] {
  const references = Object.entries(local.references).flatMap(([url, pin]) =>
    onImage(pin)
      ? [
          {
            volumeId: pin.volumeId,
            title: pin.volume,
            ...on(pin),
            about: {
              kind: 'reference' as const,
              by: provenance(pin),
              url,
              recordKey: recordKey({ url, recordId: null })
            }
          }
        ]
      : []
  );
  return [...volumeEntries(local.volumes), ...references];
}

function entriesOf(pins: KeptPins) {
  return pins.flatMap(localEntries);
}

// The pins of the Volume in `entries` that `filming` leaves out.
function staleIn(entries: Entry[], filming: Filming) {
  return split(filming, entries).stale.map((e): StalePin => ({
    ...e.about,
    image: e.image
  }));
}

// ---------------------------------------------------------------- the app

// The new Astia scan of the Volume of the cached list, before the switch. The
// result is null when the Astia list is the same as the cache.
async function rescanOf(
  astia: Astia,
  kept: () => Promise<KeptPins>,
  volumeId: string
): Promise<Rescan | null> {
  const [cached, now] = await Promise.all([
    astia.volumeImages(volumeId),
    astia.peekImages(volumeId)
  ]);
  if (sameIds(cached, now)) return null;
  const entries = entriesOf(await kept()).filter(
    (e) => e.volumeId === volumeId
  );
  return {
    cached: cached.length,
    images: now.length,
    stale: staleIn(entries, { volumeId, files: now })
  };
}

interface RescanReads {
  astia: Astia;
  images: Pick<StorageImages, 'refresh'>;
  kept: () => Promise<KeptPins>;
}

// Switches the Volume to the new Astia filming. The result gives the viewer
// URLs of its Images, and the new scan. The scan is null when there was no new
// scan.
export async function switchFilming(
  { astia, images, kept }: RescanReads,
  volumeId: string
) {
  const rescan = await rescanOf(astia, kept, volumeId);
  await images.refresh(volumeId);
  return { urls: await viewerUrls(astia, volumeId), rescan };
}

// GET the new scan of the Volume before the switch, as `{ rescan }`. The switch
// is an operation of a dataset, because the dataset records it in its Changes.
export async function routeRescan(
  { astia, kept }: RescanReads,
  req: Request,
  volumeId: string
) {
  if (req.method !== 'GET') {
    return new Response('method not allowed', { status: 405 });
  }
  return Response.json({ rescan: await rescanOf(astia, kept, volumeId) });
}
