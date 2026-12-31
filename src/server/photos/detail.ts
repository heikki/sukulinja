// Tells if two pictures that lie on each other show the same thing (ADR-0048).
// The score of the fit is mostly about large light and dark areas. Two old
// photos often have the same ones, for example a light sky or a dark suit. So
// this check compares only the small details of the two pictures.

import type { PhotoFit } from '@/shared/types';

import { correlation, halved, resampled, sumsIn, turned } from './register';
import type { Gray } from './register';

// Below this score, the details tell that the new version is another picture.
// With 80 photos and paintings, a different picture gave 0.3 at most. The same
// picture gave 0.4 or more, also when it was faded, noisy, soft or crooked.
export const SAME_DETAIL = 0.35;

// The check uses a new version with a long side of this many pixels.
const LONG_SIDE = 128;
// A detail is the difference of a pixel from the mean of the pixels up to this
// distance.
const NEAR = 4;
// The noise of a flat area is not a detail. This brightness is added to the
// spread of each area, so its noise stays small.
const NOISE = 6;
// The fit can be wrong by this many pixels on the small pictures.
const SLACK = 2;

interface Size {
  width: number;
  height: number;
}

// The picture at `part` of its size. A half has the mean of its pixels, so
// the small picture has no false details.
function shrunk(g: Gray, part: number): Gray {
  let from = g;
  let left = part;
  while (left <= 0.5) {
    from = halved(from);
    left *= 2;
  }
  return resampled(
    from,
    Math.max(1, Math.round(g.width * part)),
    Math.max(1, Math.round(g.height * part))
  );
}

// Only the details of the picture. Each area has about the same contrast, so a
// faded picture has the same details.
function detailsOf(g: Gray): Gray {
  const pixels = new Float32Array(g.pixels.length);
  for (let y = 0; y < g.height; y++) {
    const y0 = Math.max(0, y - NEAR);
    const y1 = Math.min(g.height, y + NEAR + 1);
    for (let x = 0; x < g.width; x++) {
      const x0 = Math.max(0, x - NEAR);
      const x1 = Math.min(g.width, x + NEAR + 1);
      const n = (x1 - x0) * (y1 - y0);
      const { sum, squares } = sumsIn(g, x0, y0, x1, y1);
      const mean = sum / n;
      const spread = Math.sqrt(Math.max(0, squares / n - mean * mean));
      const i = y * g.width + x;
      pixels[i] = (g.pixels[i]! - mean) / (spread + NOISE);
    }
  }
  return { ...g, pixels };
}

// How well the details of the old picture agree with the new one at the fit,
// from -1 to 1. The fit is in the pixels of the full files, as `register` gives
// it.
export function detailScore(
  old: { gray: Gray; size: Size },
  now: { gray: Gray; size: Size },
  fit: PhotoFit
) {
  const { gray } = now;
  const part = Math.min(1, LONG_SIDE / Math.max(gray.width, gray.height));
  // The size of the small new picture, as a part of the full file.
  const k = (part * gray.width) / now.size.width;
  const oldPart = (fit.scale * k * old.size.width) / old.gray.width;
  const a = detailsOf(shrunk(turned(old.gray, fit.turn), oldPart));
  const b = detailsOf(shrunk(gray, part));
  const x = Math.round(fit.x * k);
  const y = Math.round(fit.y * k);
  let best = -1;
  for (let dy = y - SLACK; dy <= y + SLACK; dy++) {
    for (let dx = x - SLACK; dx <= x + SLACK; dx++) {
      best = Math.max(best, correlation(a, b, dx, dy) ?? -1);
    }
  }
  return best;
}
