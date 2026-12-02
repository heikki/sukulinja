import type { PersonRow, PhotoCrop } from '@/common/types';

// The browser makes the avatars from the original photo and the marked crop. So
// the crop stays adjustable, because it is only metadata, and the rendered face
// is sharp. createImageBitmap scales down with high-quality filtering. A live
// SVG crop becomes soft under the zoom transform of the chart. The cache keeps
// the results by (photo, crop) for the session.

// Two times the screen avatar at maximum zoom (28px radius -> 56px box, zoom 2,
// DPR 2). This keeps it sharp without very large bitmaps.
const TARGET_PX = 256;

// The limit of kept object URLs. So a long session with many people does not
// hold unlimited blob memory. A rendered chart has far fewer avatars than this,
// so an eviction never drops an avatar that is on the screen.
const MAX_ENTRIES = 512;

const ready = new Map<string, string>();
const failed = new Set<string>();
const inflight = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();

// The re-render hook. It runs when avatars are ready, at most one time in each
// microtask.
export function onAvatarReady(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Makes one repaint from many completions. It runs in a microtask, not in rAF,
// so avatars still appear when the tab is hidden.
let notifyScheduled = false;
function scheduleNotify() {
  if (notifyScheduled) return;
  notifyScheduled = true;
  queueMicrotask(() => {
    notifyScheduled = false;
    for (const listener of listeners) listener();
  });
}

// LRU on access, so an eviction drops the least recently used entry.
function getReady(key: string) {
  const url = ready.get(key);
  if (url === undefined) return undefined;
  ready.delete(key);
  ready.set(key, url);
  return url;
}

function setReady(key: string, url: string) {
  ready.set(key, url);
  for (const [oldKey, oldUrl] of ready) {
    if (ready.size <= MAX_ENTRIES) break;
    ready.delete(oldKey);
    URL.revokeObjectURL(oldUrl);
  }
}

// The image of the avatar of a person: their marked face after its crop, or the
// whole photo when no face is marked. Null gives the silhouette. A face during
// its crop is null, and a failed face is also null (see faceHref).
export function avatarHref(
  person: PersonRow,
  mediaUrl: (storedPath: string) => string
) {
  if (person.photo_path === null) return null;
  const photo = mediaUrl(person.photo_path);
  const { crop } = person;
  if (crop === null) return photo;
  const face = faceHref(photo, crop);
  return typeof face === 'object' ? face.cropped : null;
}

// The face that `crop` marks on `photo`. It is an object URL after the crop,
// 'cropping' before that, and 'failed' after a failure. The cache does not try
// a failed photo again until a reload. So a broken photo cannot start a loop of
// fetches and repaints. onAvatarReady runs as each face is ready.
export type Face = { cropped: string } | 'cropping' | 'failed';

export function faceHref(photo: string, crop: PhotoCrop): Face {
  const { left, top, width, height } = crop;
  const key = `${photo}|${left},${top},${width},${height}`;
  const url = getReady(key);
  if (url !== undefined) return { cropped: url };
  if (failed.has(key)) return 'failed';
  if (!inflight.has(key)) inflight.set(key, generate(photo, crop, key));
  return 'cropping';
}

// True when the crop of a face failed. Then the avatar keeps its silhouette,
// and the tile of the Photo in the person panel shows the whole photo.
function fail(key: string) {
  failed.add(key);
  scheduleNotify();
}

async function generate(photo: string, crop: PhotoCrop, key: string) {
  try {
    // Covers the round avatar with a centred square of the shorter side of the
    // crop.
    const side = Math.min(crop.width, crop.height);
    const sx = crop.left + (crop.width - side) / 2;
    const sy = crop.top + (crop.height - side) / 2;
    const blob = await fetch(photo).then((r) => r.blob());
    const bitmap = await createImageBitmap(blob, sx, sy, side, side, {
      resizeWidth: TARGET_PX,
      resizeHeight: TARGET_PX,
      resizeQuality: 'high'
    });
    const canvas = new OffscreenCanvas(TARGET_PX, TARGET_PX);
    const ctx = canvas.getContext('2d');
    if (ctx === null) {
      fail(key);
      return;
    }
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const out = await canvas.convertToBlob({
      type: 'image/jpeg',
      quality: 0.9
    });
    setReady(key, URL.createObjectURL(out));
    scheduleNotify();
  } catch {
    // A broken photo, or one that does not decode. The cache records it, so a
    // repaint does not fetch it again.
    fail(key);
  } finally {
    inflight.delete(key);
  }
}
