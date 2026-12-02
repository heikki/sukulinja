// The routes outside a dataset that all datasets share and that are not
// operations (shared-operations.ts). They give the Images of an Astia Volume,
// and tell whether Astia scanned a Volume again. The switch to a new filming is
// an operation of a dataset (operations.ts).

import { basename } from 'node:path';

import {
  ASTIA_FAILED,
  AstiaError,
  NoImageError,
  viewerUrls
} from './astia/astia';
import type { Astia, ImageRef } from './astia/astia';
import { routeRescan } from './myheritage';
import type { KeptPins } from './myheritage';
import { OffloadedError } from './storage';
import type { StorageImages } from './storage';

const ASTIA_RE =
  /^\/astia\/volumes\/(?<volumeId>\d+)\/(?:images(?:\/(?<n>\d+))?|(?<rescan>rescan))$/u;

// The data of the shared routes: Astia, the Images that Storage keeps, and the
// pins of all datasets on them.
interface Shared {
  astia: Astia;
  images: StorageImages;
  kept: () => Promise<KeptPins>;
}

// A failed request to Astia answers 502, with words that the Scan viewer can
// show. Any other error is a bug, and the function throws it again.
function astiaFailed(err: unknown) {
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- rethrown as caught
  if (!(err instanceof AstiaError)) throw err;
  return new Response(ASTIA_FAILED, {
    status: 502
  });
}

async function handleViewerUrls(astia: Astia, volumeId: string) {
  const urls = await viewerUrls(astia, volumeId).catch(astiaFailed);
  return urls instanceof Response ? urls : Response.json(urls);
}

// Serves one Image. `?size=thumb` gives the 250px thumbnail. The webview keeps
// the Image by its file id and asks each time, because a new scan puts another
// photograph at the same number.
async function handleAstiaImage(
  images: StorageImages,
  req: Request,
  at: ImageRef
) {
  const thumb = new URL(req.url).searchParams.get('size') === 'thumb';
  const size = thumb ? 'thumb' : 'full';
  // Null means that the Volume has no such Image. When the client leaves, the
  // request gets the same answer as an Astia failure. No one reads it.
  const path = await images
    .image(at, size, req.signal)
    .catch((err: unknown) =>
      err instanceof NoImageError
        ? new Response('Astia no longer has this Image.', { status: 410 })
        : err instanceof OffloadedError
          ? new Response('This Image is offloaded.', { status: 409 })
          : astiaFailed(
              req.signal.aborted ? new AstiaError('client left') : err
            )
    );
  if (path instanceof Response) return path;
  if (path === null) return new Response('image not found', { status: 404 });
  const etag = `"${basename(path, '.jpg')}"`;
  const headers = { 'Cache-Control': 'no-cache', 'ETag': etag };
  if (req.headers.get('If-None-Match') === etag) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(Bun.file(path), {
    headers: { ...headers, 'Content-Type': 'image/jpeg' }
  });
}

// Routes for an Astia Volume: the Astia viewer URLs of its Images in order, one
// Image, or the new Astia scan of the Volume.
async function routeAstia(shared: Shared, req: Request, pathname: string) {
  const m = ASTIA_RE.exec(pathname);
  if (m === null) return null;
  const { astia, images } = shared;
  const { volumeId, n, rescan } = m.groups!;
  if (rescan !== undefined) {
    return await routeRescan(shared, req, volumeId!).catch(astiaFailed);
  }
  if (req.method !== 'GET') {
    return new Response('method not allowed', { status: 405 });
  }
  return n === undefined
    ? await handleViewerUrls(astia, volumeId!)
    : await handleAstiaImage(images, req, {
        volumeId: volumeId!,
        image: Number(n)
      });
}

// Answers a shared route. The result is null for any other path.
export async function routeShared(
  shared: Shared,
  req: Request,
  pathname: string
) {
  return await routeAstia(shared, req, pathname);
}
