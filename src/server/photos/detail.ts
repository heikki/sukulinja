// Tells if two pictures that lie on each other show the same thing (ADR-0048).
// The score of the fit is mostly about large light and dark areas. Two old
// photos often have the same ones, for example a light sky or a dark suit. So
// this check compares only the small details of the two pictures.

import type { PhotoFit } from '@/shared/types';

import {
  correlation,
  halved,
  resampled,
  sumsIn,
  SURE,
  turned
} from './register';
import type { Gray } from './register';

// From this score up, the details tell that the pictures are the same. With 80
// photos and paintings, two different pictures almost always gave less. The
// same picture gave 0.4 or more, also when it was faded, soft or crooked.
const SAME_DETAIL = 0.35;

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
// The check leaves out this part of each side. The white border of a print and
// the edge of a scan look the same in different pictures.
const EDGE = 0.15;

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

// How much the brightness changes in an area: the standard deviation.
function spreadIn(g: Gray, x0: number, y0: number, x1: number, y1: number) {
  const n = (x1 - x0) * (y1 - y0);
  const { sum, squares } = sumsIn(g, x0, y0, x1, y1);
  const mean = sum / n;
  return { mean, spread: Math.sqrt(Math.max(0, squares / n - mean * mean)) };
}

function blank(g: Gray) {
  return spreadIn(g, 0, 0, g.width, g.height).spread < NOISE;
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
      const { mean, spread } = spreadIn(g, x0, y0, x1, y1);
      const i = y * g.width + x;
      pixels[i] = (g.pixels[i]! - mean) / (spread + NOISE);
    }
  }
  return { ...g, pixels };
}

// The middle of the area that the old picture has in common with the new one,
// with its place on the new one. `a` is the size of the old picture.
function middleOf(a: Size, b: Gray, x: number, y: number) {
  const x0 = Math.max(0, x);
  const y0 = Math.max(0, y);
  const w = Math.min(b.width, x + a.width) - x0;
  const h = Math.min(b.height, y + a.height) - y0;
  const left = Math.round(x0 + w * EDGE);
  const top = Math.round(y0 + h * EDGE);
  const width = Math.max(1, Math.round(w * (1 - 2 * EDGE)));
  const height = Math.max(1, Math.round(h * (1 - 2 * EDGE)));
  return { left, top, width, height };
}

function cropped(g: Gray, at: Size & { left: number; top: number }): Gray {
  const { left, top, width, height } = at;
  const pixels = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const from = (top + y) * g.width + left;
    pixels.set(g.pixels.subarray(from, from + width), y * width);
  }
  return { width, height, pixels };
}

// The best correlation of the two pictures near (x, y), from -1 to 1.
function bestNear(a: Gray, b: Gray, x: number, y: number) {
  let best = -1;
  for (let dy = y - SLACK; dy <= y + SLACK; dy++) {
    for (let dx = x - SLACK; dx <= x + SLACK; dx++) {
      best = Math.max(best, correlation(a, b, dx, dy) ?? -1);
    }
  }
  return best;
}

// Tells if the two pictures show the same thing at the fit. The fit is in the
// pixels of the full files, as `register` gives it. The answer is "unknown" when
// the pictures agree but their details do not. A soft picture with much grain
// has no details that a second scan has too. Two blank pages tell nothing.
export function sameThing(
  old: { gray: Gray; size: Size },
  now: { gray: Gray; size: Size },
  fit: PhotoFit
): 'yes' | 'no' | 'unknown' {
  const { gray } = now;
  const part = Math.min(1, LONG_SIDE / Math.max(gray.width, gray.height));
  // The size of the small new picture, as a part of the full file.
  const k = (part * gray.width) / now.size.width;
  const oldPart = (fit.scale * k * old.size.width) / old.gray.width;
  const a = shrunk(turned(old.gray, fit.turn), oldPart);
  const b = shrunk(gray, part);
  const x = Math.round(fit.x * k);
  const y = Math.round(fit.y * k);
  const middle = middleOf(a, b, x, y);
  const dx = x - middle.left;
  const dy = y - middle.top;
  const details = cropped(detailsOf(b), middle);
  if (bestNear(detailsOf(a), details, dx, dy) >= SAME_DETAIL) return 'yes';
  const inside = cropped(b, middle);
  const under = cropped(a, {
    ...middle,
    left: middle.left - x,
    top: middle.top - y
  });
  if (blank(inside) && blank(under)) return 'unknown';
  return bestNear(a, inside, dx, dy) >= SURE ? 'unknown' : 'no';
}
