// The thumbnail of a Photo, for the tiles of the Photos tab and the person
// panel. It is the picture scaled to a few hundred pixels. The app makes it at
// the first request and keeps it in the `thumbs` folder next to the media of
// the dataset. The content of a media file gives its name, so its thumbnail
// never becomes old. So the app makes it one time, and the browser keeps both
// in its cache for all time. When the app cannot scale a picture (a HEIC on a
// system without the codec), it serves the whole picture.

import { mkdir, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';

// The tiles of the Photos tab and the person panel are about 7rem wide at most.
// This size covers them at two times the density.
const SHORT_EDGE = 320;
const JPEG_QUALITY = 80;

// The content of media and thumbnails gives their names, so they never change.
export const FOREVER = 'public, max-age=31536000, immutable';

// The folder of the thumbnails of the media in `mediaDir`.
export function thumbsDirOf(mediaDir: string) {
  return join(dirname(mediaDir), 'thumbs');
}

function thumbPath(mediaDir: string, name: string) {
  return join(thumbsDirOf(mediaDir), `${name}.jpg`);
}

// The thumbnails that the app makes now, so that many tiles at once make each
// thumbnail only one time. It also keeps the pictures that the app cannot
// scale. The app does not try them again until it restarts.
const making = new Map<string, Promise<Made>>();
const unscalable = new Set<string>();

// The result: made, or the picture cannot be scaled, or the save failed (for
// example, on a full disk). A later request tries a failed save again.
type Made = 'made' | 'unscalable' | 'unsaved';

async function scaled(source: string) {
  try {
    const { width, height } = await new Bun.Image(source).metadata();
    const scale = Math.min(1, SHORT_EDGE / Math.min(width, height));
    return await new Bun.Image(source)
      .resize(
        Math.max(1, Math.round(width * scale)),
        Math.max(1, Math.round(height * scale))
      )
      .jpeg({ quality: JPEG_QUALITY })
      .bytes();
  } catch {
    return null;
  }
}

async function make(source: string, target: string): Promise<Made> {
  const bytes = await scaled(source);
  if (bytes === null) return 'unscalable';
  // The function writes to a separate file and then moves it, so no one sees a
  // half-made thumbnail.
  const part = `${target}.${process.pid}.part`;
  try {
    await mkdir(dirname(target), { recursive: true });
    await Bun.write(part, bytes);
    await rename(part, target);
    return 'made';
  } catch {
    await rm(part, { force: true }).catch(() => undefined);
    return 'unsaved';
  }
}

// The thumbnail of `name`, an existing file of `mediaDir`. The result is the
// path to serve. It is the file itself when there is no thumbnail.
export async function thumbnail(mediaDir: string, name: string) {
  const source = join(mediaDir, name);
  const target = thumbPath(mediaDir, name);
  if (unscalable.has(source)) return source;
  if (await Bun.file(target).exists()) return target;
  let made = making.get(target);
  if (made === undefined) {
    made = make(source, target);
    making.set(target, made);
    void made.finally(() => {
      making.delete(target);
    });
  }
  const how = await made;
  if (how === 'made') return target;
  if (how === 'unscalable') unscalable.add(source);
  return source;
}

// Removes the thumbnail of a file. A missing thumbnail is not an error.
export async function removeThumbnail(mediaDir: string, name: string) {
  await rm(thumbPath(mediaDir, name), { force: true });
}

// Makes the missing thumbnails of `names`, one at a time, so they are ready
// when the Photos tab opens first. A thumbnail that exists costs one check on
// disk.
export async function warmThumbnails(mediaDir: string, names: string[]) {
  for (const name of names) {
    // eslint-disable-next-line no-await-in-loop -- one at a time, in the background
    if (await Bun.file(join(mediaDir, name)).exists()) {
      // eslint-disable-next-line no-await-in-loop -- as above
      await thumbnail(mediaDir, name);
    }
  }
}
