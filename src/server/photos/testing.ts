// Made-up pictures for the tests of the Photo versions (ADR-0048).

import { writePng } from '@/server/common/png';

import type { Gray } from './register';

// A smooth random scene, as a function of a place in the world.
export function scene(seed: number) {
  let s = seed;
  function random() {
    s = (s * 1_103_515_245 + 12_345) % 2_147_483_648;
    return s / 2_147_483_648;
  }
  const blobs = Array.from({ length: 60 }, () => ({
    x: random() * 100,
    y: random() * 100,
    r: 2 + random() * 10,
    v: random() * 200 - 100
  }));
  return (x: number, y: number) =>
    blobs.reduce(
      (sum, b) =>
        sum + b.v * Math.exp(-((x - b.x) ** 2 + (y - b.y) ** 2) / b.r ** 2),
      128
    );
}

// A picture of the world rectangle from (x, y) with this width, at this many
// pixels for one unit of the world.
export function shot(
  f: (x: number, y: number) => number,
  at: { x: number; y: number; width: number; height: number },
  perUnit: number
): Gray {
  const width = Math.round(at.width * perUnit);
  const height = Math.round(at.height * perUnit);
  const pixels = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      pixels[y * width + x] = f(
        at.x + (x + 0.5) / perUnit,
        at.y + (y + 0.5) / perUnit
      );
    }
  }
  return { width, height, pixels };
}

// The grey picture as a PNG file.
export function pngOf(g: Gray) {
  const pixels = new Uint8Array(g.width * g.height);
  for (let i = 0; i < pixels.length; i++) {
    pixels[i] = Math.max(0, Math.min(255, Math.round(g.pixels[i]!)));
  }
  return writePng({
    width: g.width,
    height: g.height,
    colorType: 0,
    channels: 1,
    pixels
  });
}
