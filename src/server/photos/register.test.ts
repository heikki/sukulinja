import { describe, expect, test } from 'bun:test';

import { fitBox, register, SURE, turned } from './register';
import type { Gray } from './register';
import { scene, shot } from './testing';

function sizeOf(g: Gray) {
  return { width: g.width, height: g.height };
}

describe('register', () => {
  const world = scene(7);
  const old = shot(world, { x: 20, y: 20, width: 60, height: 45 }, 4);

  test('finds a larger crop at a higher resolution', () => {
    // The new scan has more border and 2.5 times the pixels on each side.
    const now = shot(world, { x: 15, y: 17, width: 70, height: 52 }, 10);
    const found = register(old, sizeOf(old), now, sizeOf(now))!;
    expect(found.score).toBeGreaterThan(SURE);
    expect(found.fit.turn).toBe(0);
    expect(found.fit.scale).toBeCloseTo(2.5, 2);
    // The old top left is at world (20, 20): (5, 3) units into the new scan.
    expect(Math.abs(found.fit.x - 50)).toBeLessThan(2);
    expect(Math.abs(found.fit.y - 30)).toBeLessThan(2);
  });

  test('gives the fit in the pixels of the full files', () => {
    const now = shot(world, { x: 15, y: 17, width: 70, height: 52 }, 10);
    // The grey pictures are a quarter and a tenth of the full files.
    const found = register(
      old,
      { width: old.width * 4, height: old.height * 4 },
      now,
      { width: now.width * 10, height: now.height * 10 }
    )!;
    expect(found.fit.scale).toBeCloseTo(6.25, 1);
    expect(Math.abs(found.fit.x - 500)).toBeLessThan(20);
    expect(Math.abs(found.fit.y - 300)).toBeLessThan(20);
  });

  test('finds a tighter crop', () => {
    const now = shot(world, { x: 25, y: 23, width: 50, height: 38 }, 6);
    const found = register(old, sizeOf(old), now, sizeOf(now))!;
    expect(found.score).toBeGreaterThan(SURE);
    expect(found.fit.scale).toBeCloseTo(1.5, 1);
    expect(Math.abs(found.fit.x + 30)).toBeLessThan(2);
    expect(Math.abs(found.fit.y + 18)).toBeLessThan(2);
  });

  test('finds a quarter turn', () => {
    const now = turned(
      shot(world, { x: 18, y: 18, width: 64, height: 49 }, 5),
      1
    );
    const found = register(old, sizeOf(old), now, sizeOf(now))!;
    expect(found.score).toBeGreaterThan(SURE);
    expect(found.fit.turn).toBe(1);
  });

  test('keeps a retouched picture of the same size in place', () => {
    const now = shot(world, { x: 20, y: 20, width: 60, height: 45 }, 4);
    // The retouch paints over a scratch.
    for (let y = 40; y < 44; y++) {
      for (let x = 60; x < 120; x++) now.pixels[y * now.width + x] = 255;
    }
    const found = register(old, sizeOf(old), now, sizeOf(now))!;
    expect(found.fit).toEqual({ turn: 0, scale: 1, x: 0, y: 0 });
  });

  test('finds the same frame at a higher resolution', () => {
    const now = shot(world, { x: 20, y: 20, width: 60, height: 45 }, 9);
    const found = register(old, sizeOf(old), now, sizeOf(now))!;
    expect(found.score).toBeGreaterThan(SURE);
    expect(found.fit.scale).toBeCloseTo(2.25, 2);
    expect(Math.abs(found.fit.x)).toBeLessThan(2);
    expect(Math.abs(found.fit.y)).toBeLessThan(2);
  });

  test('finds a small move in a frame of the same shape', () => {
    // The new scan has the same shape, but it starts one unit to the right.
    const now = shot(world, { x: 21, y: 20, width: 60, height: 45 }, 9);
    const found = register(old, sizeOf(old), now, sizeOf(now))!;
    expect(found.score).toBeGreaterThan(SURE);
    expect(found.fit.scale).toBeCloseTo(2.25, 2);
    expect(Math.abs(found.fit.x + 9)).toBeLessThan(2);
    expect(Math.abs(found.fit.y)).toBeLessThan(2);
  });

  test('is not sure of another picture', () => {
    const other = shot(scene(99), { x: 0, y: 0, width: 80, height: 60 }, 5);
    const found = register(old, sizeOf(old), other, sizeOf(other));
    expect(found === null || found.score < SURE).toBe(true);
  });
});

describe('fitBox', () => {
  const size = { width: 100, height: 50 };

  test('scales and moves a Box', () => {
    const fit = { turn: 0, scale: 2, x: -10, y: 5 };
    const box = { left: 10, top: 10, width: 20, height: 10 };
    expect(fitBox(box, fit, size, { width: 300, height: 200 })).toEqual({
      left: 10,
      top: 25,
      width: 40,
      height: 20
    });
  });

  test('turns a Box with the picture', () => {
    const fit = { turn: 1, scale: 1, x: 0, y: 0 };
    const box = { left: 10, top: 5, width: 20, height: 10 };
    // A clockwise quarter turn puts the top left corner at the top right.
    expect(fitBox(box, fit, size, { width: 50, height: 100 })).toEqual({
      left: 35,
      top: 10,
      width: 10,
      height: 20
    });
  });

  test('drops a Box that falls outside', () => {
    const fit = { turn: 0, scale: 1, x: -50, y: 0 };
    const box = { left: 10, top: 10, width: 20, height: 10 };
    expect(fitBox(box, fit, size, size)).toBeNull();
  });
});
