// The frame of the transform of the viewer: the size of an Image in pixels. A
// thumbnail comes first and sets a provisional frame. Then the full Image
// replaces it without a move of the view.

import type { Point, Transform, Viewport } from '@/client/pan-zoom';
import type { Box } from '@/common/types';

import { newBox } from '../box-stage/geometry';

export interface Frame {
  size: Viewport;
  // From a thumbnail. The pixels of the full Image are not known yet.
  provisional: boolean;
}

// Within 1%: the same page in a photograph of another size.
function sameShape(a: Viewport, b: Viewport) {
  return Math.abs(a.width / a.height / (b.width / b.height) - 1) < 0.01;
}

// The Astia thumbnails are about a thirtieth of the full Image. A frame from a
// thumbnail uses this ratio, so it fits as the full Image will.
const THUMB_SCALE = 30;

// A thumbnail gives a frame when there is none, or its shape when the shape is
// different from the last Image. `fit` is true when the view must make a new
// fit.
export function frameForThumb(frame: Frame | null, thumb: Viewport) {
  if (frame === null) {
    const size = {
      width: thumb.width * THUMB_SCALE,
      height: thumb.height * THUMB_SCALE
    };
    return { frame: { size, provisional: true }, fit: true };
  }
  if (sameShape(frame.size, thumb)) return { frame, fit: false };
  const width = frame.size.width;
  const size = { width, height: (width * thumb.height) / thumb.width };
  return { frame: { size, provisional: true }, fit: true };
}

// The size of the full Image becomes the frame. Over a provisional frame of the
// same shape, the scale of the view multiplies by `rescale`, so it stays in
// place on the screen. A frame of another size or shape gets a new fit.
export function frameForFull(frame: Frame | null, full: Viewport) {
  const next: Frame = { size: full, provisional: false };
  if (frame === null) return { frame: next, fit: true, rescale: 1 };
  const { size } = frame;
  if (size.width === full.width && size.height === full.height) {
    return { frame: next, fit: false, rescale: 1 };
  }
  if (frame.provisional && sameShape(size, full)) {
    return { frame: next, fit: false, rescale: size.width / full.width };
  }
  return { frame: next, fit: true, rescale: 1 };
}

export type Loading = 'loading' | 'shown' | 'failed';

// The progress of the shown Image: its thumbnail after its load, and if the
// full Image fades in over it.
interface Arrival {
  thumb: Viewport | null;
  loading: Loading;
  fading: boolean;
}

// The drawing of the stage, as CSS transforms. Null hides a part.
//
// - The frame shows empty until something comes.
// - The thumbnail shows blurred until the full Image fades in over it. It does
//   not show under the note of a failed Image, because it would make the note
//   hard to read.
// - Without a thumbnail, the last full Image stays while the next loads. So a
//   cached Image does not flicker.
export function layers(
  view: Transform | null,
  frame: Frame | null,
  { thumb, loading, fading }: Arrival
) {
  if (view === null || frame === null) {
    return { frame: null, thumb: null, full: null, fade: false };
  }
  const at = `translate(${view.pan.x}px, ${view.pan.y}px) scale(${view.scale})`;
  const thumbShown = thumb !== null && (loading === 'loading' || fading);
  const fullShown =
    loading === 'shown' || (loading === 'loading' && thumb === null);
  return {
    frame: at,
    // It draws at its own size and scales up to the frame. This keeps the blur
    // cheap.
    thumb: thumbShown ? `${at} scale(${frame.size.width / thumb.width})` : null,
    full: fullShown ? at : null,
    fade: fading
  };
}

// The entries show their marks after the full Image shows, not over the blurred
// thumbnail. The frame of the thumbnail is only an estimate of the size of the
// full Image.
export function entriesShown(frame: Frame | null, loading: Loading) {
  return frame !== null && !frame.provisional && loading === 'shown';
}

// The usual size of the Box of an entry, in fractions of its Image: the median
// of the saved Boxes until now.
const ENTRY_SIZE = { width: 0.29, height: 0.025 };

// A new entry Box with its centre at `at`, in pixels of the Image of `size`. It
// has the size of the other entries of the Image, or the usual size of entries.
export function newEntryBox(at: Point, others: Box[], size: Viewport) {
  return newBox(at, others, size, ENTRY_SIZE);
}
