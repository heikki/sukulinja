// Finds where an old version of a Photo lies on a new version (ADR-0048). The
// new version can have a higher resolution, a different crop, or a turn of a
// quarter. The function compares grey pictures with the normalised cross
// correlation. It searches roughly on small pictures, and then it makes the
// best results more exact on larger pictures.

import type { Box, PhotoFit } from '@/shared/types';

// A grey picture: one brightness value for each pixel, row by row.
export interface Gray {
  width: number;
  height: number;
  pixels: Float32Array;
}

// The result: the fit and its score from -1 to 1. A score near 1 tells that
// the two pictures show the same thing.
export interface Registration {
  fit: PhotoFit;
  score: number;
}

// A score from this one up is sure: the fit moves the Tags with no question.
// The same picture gives almost 1. Two different pictures can give 0.8.
export const SURE = 0.9;
// A score below this one tells that the new version is another picture.
export const SAME = 0.6;
// A retouched version of the same size keeps the Tags in place from this
// score up.
const RETOUCHED = 0.9;

// The rough search uses pictures with a long side of this many pixels.
const ROUGH = 32;
// The rough search tries these sizes for the old version. Each size is a part
// of the long side of the new version.
const SMALLEST = 0.5;
const LARGEST = 2;
const SCALE_STEP = 1.04;
// The two pictures must have this part of the smaller one in common.
const MIN_OVERLAP = 0.5;
// The number of rough results that the search makes more exact.
const KEPT = 6;
// The large levels take the most time. From levels with a long side of this
// many pixels up, the search makes fewer results more exact.
const LARGE = 128;
// On a large level, the search keeps this number of the best results. It also
// keeps each result with a score near the best one.
const LARGE_KEPT = 2;
const NEAR_BEST = 0.02;
// Two files have the same shape when their sides agree to this part.
const SAME_SHAPE = 0.002;
// A fit of the same frame skips the rough search from this score up.
const SAME_FRAME = 0.98;

export function halved(g: Gray): Gray {
  const width = Math.max(1, Math.floor(g.width / 2));
  const height = Math.max(1, Math.floor(g.height / 2));
  const pixels = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const y0 = Math.min(2 * y, g.height - 1);
    const y1 = Math.min(2 * y + 1, g.height - 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.min(2 * x, g.width - 1);
      const x1 = Math.min(2 * x + 1, g.width - 1);
      pixels[y * width + x] =
        (g.pixels[y0 * g.width + x0]! +
          g.pixels[y0 * g.width + x1]! +
          g.pixels[y1 * g.width + x0]! +
          g.pixels[y1 * g.width + x1]!) /
        4;
    }
  }
  return { width, height, pixels };
}

// Turns the picture clockwise by `turn` quarters.
export function turned(g: Gray, turn: number): Gray {
  const t = ((turn % 4) + 4) % 4;
  if (t === 0) return g;
  const width = t === 2 ? g.width : g.height;
  const height = t === 2 ? g.height : g.width;
  const pixels = new Float32Array(width * height);
  for (let y = 0; y < g.height; y++) {
    for (let x = 0; x < g.width; x++) {
      const [nx, ny] =
        t === 1
          ? [g.height - 1 - y, x]
          : t === 2
            ? [g.width - 1 - x, g.height - 1 - y]
            : [y, g.width - 1 - x];
      pixels[ny * width + nx] = g.pixels[y * g.width + x]!;
    }
  }
  return { width, height, pixels };
}

// Scales the picture to the size with bilinear sampling.
export function resampled(g: Gray, width: number, height: number): Gray {
  const pixels = new Float32Array(width * height);
  const sx = g.width / width;
  const sy = g.height / height;
  for (let y = 0; y < height; y++) {
    const fy = Math.min(Math.max((y + 0.5) * sy - 0.5, 0), g.height - 1);
    const y0 = Math.floor(fy);
    const y1 = Math.min(y0 + 1, g.height - 1);
    const wy = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = Math.min(Math.max((x + 0.5) * sx - 0.5, 0), g.width - 1);
      const x0 = Math.floor(fx);
      const x1 = Math.min(x0 + 1, g.width - 1);
      const wx = fx - x0;
      const top =
        g.pixels[y0 * g.width + x0]! * (1 - wx) +
        g.pixels[y0 * g.width + x1]! * wx;
      const bottom =
        g.pixels[y1 * g.width + x0]! * (1 - wx) +
        g.pixels[y1 * g.width + x1]! * wx;
      pixels[y * width + x] = top * (1 - wy) + bottom * wy;
    }
  }
  return { width, height, pixels };
}

// The sums of the pixels and of their squares, in each rectangle from the top
// left. The tables have one more row and one more column of zeros. Four values
// give the sum in any rectangle.
interface Sums {
  width: number;
  s: Float64Array;
  ss: Float64Array;
}

// The search uses each picture many times. It keeps the sums of each picture.
// Each search starts with no kept sums, because a caller can change the pixels
// of a picture between two searches.
let sumsOfGray = new WeakMap<Gray, Sums>();

function sumsOf(g: Gray): Sums {
  const kept = sumsOfGray.get(g);
  if (kept !== undefined) return kept;
  const width = g.width + 1;
  const s = new Float64Array(width * (g.height + 1));
  const ss = new Float64Array(width * (g.height + 1));
  for (let y = 0; y < g.height; y++) {
    let row = 0;
    let rowSquares = 0;
    for (let x = 0; x < g.width; x++) {
      const v = g.pixels[y * g.width + x]!;
      row += v;
      rowSquares += v * v;
      const i = (y + 1) * width + x + 1;
      s[i] = s[i - width]! + row;
      ss[i] = ss[i - width]! + rowSquares;
    }
  }
  const sums = { width, s, ss };
  sumsOfGray.set(g, sums);
  return sums;
}

// The correlation of `a` on `b`, with the top left of `a` at (dx, dy) on `b`.
// It is null when the two have too little in common.
function correlation(a: Gray, b: Gray, dx: number, dy: number) {
  const x0 = Math.max(0, dx);
  const y0 = Math.max(0, dy);
  const x1 = Math.min(b.width, dx + a.width);
  const y1 = Math.min(b.height, dy + a.height);
  const n = (x1 - x0) * (y1 - y0);
  const smaller = Math.min(a.width * a.height, b.width * b.height);
  if (x1 <= x0 || y1 <= y0 || n < MIN_OVERLAP * smaller) return null;
  const ax0 = x0 - dx;
  // The corners of the rectangle in the sums of `a` and of `b`, as indexes.
  const { width: wa, s: ta, ss: tta } = sumsOf(a);
  const { width: wb, s: tb, ss: ttb } = sumsOf(b);
  const a00 = (y0 - dy) * wa + ax0;
  const a01 = a00 + (x1 - x0);
  const a10 = a00 + (y1 - y0) * wa;
  const a11 = a10 + (x1 - x0);
  const b00 = y0 * wb + x0;
  const b01 = b00 + (x1 - x0);
  const b10 = b00 + (y1 - y0) * wb;
  const b11 = b10 + (x1 - x0);
  const sa = ta[a11]! - ta[a01]! - ta[a10]! + ta[a00]!;
  const saa = tta[a11]! - tta[a01]! - tta[a10]! + tta[a00]!;
  const sb = tb[b11]! - tb[b01]! - tb[b10]! + tb[b00]!;
  const sbb = ttb[b11]! - ttb[b01]! - ttb[b10]! + ttb[b00]!;
  // Only the sum of the products needs each pixel.
  let sab = 0;
  for (let y = y0; y < y1; y++) {
    let ai = (y - dy) * a.width + ax0;
    let bi = y * b.width + x0;
    for (let x = x0; x < x1; x++) {
      sab += a.pixels[ai++]! * b.pixels[bi++]!;
    }
  }
  const cov = sab - (sa * sb) / n;
  const va = saa - (sa * sa) / n;
  const vb = sbb - (sb * sb) / n;
  // A flat area tells nothing.
  if (va <= 1e-6 * n || vb <= 1e-6 * n) return null;
  return cov / Math.sqrt(va * vb);
}

// The pictures from the full size down to the rough size, the full size first.
function pyramid(g: Gray) {
  const levels = [g];
  while (Math.max(levels.at(-1)!.width, levels.at(-1)!.height) > ROUGH) {
    levels.push(halved(levels.at(-1)!));
  }
  return levels;
}

// The old picture with the fit, at the size of a level of the new one. `k` is
// the size of the level, as a part of the full new version.
function placed(old: Gray[], fit: PhotoFit, k: number) {
  const base = old[0]!;
  const side = fit.scale * k;
  const width = Math.max(1, Math.round(base.width * side));
  const height = Math.max(1, Math.round(base.height * side));
  // The level of the old picture that is just larger than the result.
  let source = base;
  for (const level of old) {
    if (level.width >= width && level.height >= height) source = level;
  }
  return resampled(source, width, height);
}

// One level of the search: the old picture in one turn, a level of the new
// picture, and the size of that level as a part of the full new version.
interface Level {
  old: Gray[];
  level: Gray;
  k: number;
}

// The old picture at each scale that the search tried at one level. A climb
// tries the same scales again, and a resample takes much time.
type Placed = Map<number, Gray>;

// Tries the fit with each scale step and each offset of one pixel from its
// own. The result is the best fit and its score.
function bestNear(
  { old, level, k }: Level,
  fit: PhotoFit,
  step: number,
  done: Placed
): Registration | null {
  let best: Registration | null = null;
  for (const factor of [1 - step, 1, 1 + step]) {
    const tried = { ...fit, scale: fit.scale * factor };
    let a = done.get(tried.scale);
    if (a === undefined) {
      a = placed(old, tried, k);
      done.set(tried.scale, a);
    }
    const cx = Math.round(fit.x * k);
    const cy = Math.round(fit.y * k);
    for (let dy = cy - 1; dy <= cy + 1; dy++) {
      for (let dx = cx - 1; dx <= cx + 1; dx++) {
        const score = correlation(a, level, dx, dy);
        if (score !== null && (best === null || score > best.score)) {
          best = { fit: { ...tried, x: dx / k, y: dy / k }, score };
        }
      }
    }
  }
  return best;
}

// Moves the fit in small steps at a level, while a step makes the score
// better. The result is null when no fit near it has enough in common.
function climbed(
  at: Level,
  from: Registration,
  steps: number[]
): Registration | null {
  let best: Registration | null = null;
  let fit = from.fit;
  for (const step of steps) {
    // Each step tries other scales, so the kept pictures of a step are not
    // used again.
    const done: Placed = new Map();
    for (let tries = 0; tries < 8; tries++) {
      const next = bestNear(at, fit, step, done);
      if (next === null) break;
      const same =
        best !== null &&
        next.fit.scale === best.fit.scale &&
        next.fit.x === best.fit.x &&
        next.fit.y === best.fit.y;
      best = next;
      fit = next.fit;
      if (same) break;
    }
  }
  return best;
}

// The offset of `a` on `b` with the best score, of each offset that leaves
// enough in common.
function bestOffset(a: Gray, b: Gray) {
  let best: { dx: number; dy: number; score: number } | null = null;
  for (let dy = -a.height; dy <= b.height; dy++) {
    for (let dx = -a.width; dx <= b.width; dx++) {
      const score = correlation(a, b, dx, dy);
      if (score !== null && (best === null || score > best.score)) {
        best = { dx, dy, score };
      }
    }
  }
  return best;
}

// The rough search: each turn, each scale and each offset on the smallest
// pictures. It keeps the best offset of each turn and scale. The result is the
// best results, the best first.
function roughly(olds: Gray[][], rough: Gray, k: number, longNew: number) {
  const found: Registration[] = [];
  for (const [turn, old] of olds.entries()) {
    const base = old[0]!;
    const longOld = Math.max(base.width, base.height);
    for (let part = SMALLEST; part <= LARGEST; part *= SCALE_STEP) {
      const fit = { turn, scale: (part * longNew) / longOld, x: 0, y: 0 };
      const best = bestOffset(placed(old, fit, k), rough);
      if (best !== null) {
        found.push({
          fit: { ...fit, x: best.dx / k, y: best.dy / k },
          score: best.score
        });
      }
    }
  }
  return distinct(found, k, 0.1, 3).slice(0, KEPT);
}

// The results with the best first. Results with almost the same fit are one
// result. Two fits are almost the same when their scales differ by less than
// the part `scaleNear`. Also their offsets must differ by less than `near`
// pixels of the level. `k` is the size of the level, as a part of the full new
// version.
function distinct(
  found: Registration[],
  k: number,
  scaleNear: number,
  near: number
) {
  const sorted = found.toSorted((p, q) => q.score - p.score);
  const kept: Registration[] = [];
  for (const r of sorted) {
    const same = kept.some(
      (s) =>
        s.fit.turn === r.fit.turn &&
        Math.abs(Math.log(s.fit.scale / r.fit.scale)) < scaleNear &&
        Math.abs(s.fit.x - r.fit.x) * k < near &&
        Math.abs(s.fit.y - r.fit.y) * k < near
    );
    if (!same) kept.push(r);
  }
  return kept;
}

// Finds the fit of the old picture on the new picture. Both pictures can be
// smaller than the full files. `oldSize` and `newSize` are the sizes of the
// full files, so the fit is in their pixels. The result is null when the
// pictures have too little in common for any fit.
export function register(
  oldGray: Gray,
  oldSize: { width: number; height: number },
  newGray: Gray,
  newSize: { width: number; height: number }
): Registration | null {
  sumsOfGray = new WeakMap();
  const kept = unchanged(oldGray, oldSize, newGray, newSize);
  if (kept !== null) return kept;
  // The scale of the old grey picture from its full file.
  const ko = oldGray.width / oldSize.width;
  const newLevels = pyramid(newGray);
  const kn = newGray.width / newSize.width;
  // The old picture in each turn. Its pixels stand for `1 / ko` full pixels.
  const olds = [0, 1, 2, 3].map((t) => pyramid(turned(oldGray, t)));
  const roughAt = newLevels.length - 1;
  function kOf(i: number) {
    return (kn * newLevels[i]!.width) / newGray.width;
  }
  // Until the end, the scale of the fit goes from the pixels of the grey old
  // picture to the full pixels of the new version.
  const longNew = Math.max(newSize.width, newSize.height);
  // The check of the same frame uses the level above the rough one, which shows
  // more detail.
  const frameAt = Math.max(0, roughAt - 1);
  const frame = { level: newLevels[frameAt]!, k: kOf(frameAt) };
  let found =
    sameFrame(olds, oldSize, frame, newSize) ??
    roughly(olds, newLevels[roughAt]!, kOf(roughAt), longNew);
  for (let i = roughAt - 1; i >= 0; i--) {
    const k = kOf(i);
    const fine = 0.02 / 2 ** (roughAt - 1 - i);
    // The last level also tries smaller steps of the scale.
    const steps = i === 0 ? [fine, fine / 2, fine / 4] : [fine];
    const level = newLevels[i]!;
    if (Math.max(level.width, level.height) >= LARGE) {
      // Two climbs can end at the same fit. The search keeps it once.
      found = distinct(found, k, 0.01, 1.5);
      const top = found[0]?.score ?? 0;
      found = found.filter(
        (r, i) => i < LARGE_KEPT || r.score >= top - NEAR_BEST
      );
    }
    found = found.flatMap((r) => {
      const at = { old: olds[r.fit.turn]!, level, k };
      const better = climbed(at, r, steps);
      return better === null ? [] : [better];
    });
  }
  const best = found.sort((p, q) => q.score - p.score)[0];
  if (best === undefined) return null;
  // The scale goes from the pixels of the grey old picture to full pixels.
  return { ...best, fit: { ...best.fit, scale: best.fit.scale * ko } };
}

// A new version often shows the same frame at another size. Then the fit
// covers the whole new version, and the search needs no rough step. The
// function tries each turn that gives the old file the shape of the new file.
// The result is the best of these fits. It is null when no fit is sure enough.
function sameFrame(
  olds: Gray[][],
  oldSize: { width: number; height: number },
  at: { level: Gray; k: number },
  newSize: { width: number; height: number }
): Registration[] | null {
  let best: Registration | null = null;
  for (const [turn, old] of olds.entries()) {
    const [w, h] =
      turn % 2 === 0
        ? [oldSize.width, oldSize.height]
        : [oldSize.height, oldSize.width];
    const shape = w / h / (newSize.width / newSize.height);
    if (Math.abs(Math.log(shape)) > SAME_SHAPE) continue;
    const fit = { turn, scale: newSize.width / old[0]!.width, x: 0, y: 0 };
    const score = correlation(placed(old, fit, at.k), at.level, 0, 0);
    if (score !== null && (best === null || score > best.score)) {
      best = { fit, score };
    }
  }
  return best !== null && best.score >= SAME_FRAME ? [best] : null;
}

// A retouched version often has the same size as the old version. Then the
// Tags stay at their place, when the pictures agree in that place. The result
// is null for any other size or for a low score.
function unchanged(
  oldGray: Gray,
  oldSize: { width: number; height: number },
  newGray: Gray,
  newSize: { width: number; height: number }
): Registration | null {
  if (newSize.width !== oldSize.width || newSize.height !== oldSize.height) {
    return null;
  }
  const a = resampled(oldGray, newGray.width, newGray.height);
  const score = correlation(a, newGray, 0, 0);
  if (score === null || score < RETOUCHED) return null;
  return { fit: { turn: 0, scale: 1, x: 0, y: 0 }, score };
}

// The Box of the old version on the new version, in whole pixels. The result is
// null when the Box is mostly outside the new version.
export function fitBox(
  box: Box,
  fit: PhotoFit,
  oldSize: { width: number; height: number },
  newSize: { width: number; height: number }
): Box | null {
  let { left, top, width, height } = box;
  let { width: w, height: h } = oldSize;
  for (let t = 0; t < ((fit.turn % 4) + 4) % 4; t++) {
    [left, top, width, height] = [h - (top + height), left, height, width];
    [w, h] = [h, w];
  }
  const x0 = left * fit.scale + fit.x;
  const y0 = top * fit.scale + fit.y;
  const x1 = x0 + width * fit.scale;
  const y1 = y0 + height * fit.scale;
  const cx0 = Math.max(0, Math.round(x0));
  const cy0 = Math.max(0, Math.round(y0));
  const cx1 = Math.min(newSize.width, Math.round(x1));
  const cy1 = Math.min(newSize.height, Math.round(y1));
  const kept = Math.max(0, cx1 - cx0) * Math.max(0, cy1 - cy0);
  const whole = (x1 - x0) * (y1 - y0);
  if (cx1 - cx0 < 1 || cy1 - cy0 < 1 || kept < 0.5 * whole) return null;
  return { left: cx0, top: cy0, width: cx1 - cx0, height: cy1 - cy0 };
}
