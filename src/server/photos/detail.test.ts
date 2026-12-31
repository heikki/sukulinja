import { expect, test } from 'bun:test';

import { detailScore, SAME_DETAIL } from './detail';
import { register, SAME } from './register';
import type { Gray } from './register';
import { scene, shot } from './testing';

function picture(gray: Gray) {
  return { gray, size: { width: gray.width, height: gray.height } };
}

// A picture with a light top and a dark bottom, as a photo with a sky, and with
// its own details.
function outdoors(seed: number, at: { x: number; width: number }) {
  const details = scene(seed);
  function world(x: number, y: number) {
    return 220 - 1.6 * y + 0.35 * (details(x, y) - 128);
  }
  return picture(shot(world, { ...at, y: 0, height: 100 }, 3));
}

function scores(
  old: ReturnType<typeof picture>,
  now: ReturnType<typeof picture>
) {
  const found = register(old.gray, old.size, now.gray, now.size)!;
  return { score: found.score, detail: detailScore(old, now, found.fit) };
}

test('two pictures with only the same light and dark areas do not agree', () => {
  const { score, detail } = scores(
    outdoors(3, { x: 0, width: 100 }),
    outdoors(8, { x: 0, width: 95 })
  );
  expect(score).toBeGreaterThan(SAME);
  expect(detail).toBeLessThan(SAME_DETAIL);
});

test('the same picture with another crop and faded colours agrees', () => {
  const now = outdoors(3, { x: 5, width: 90 });
  now.gray.pixels = now.gray.pixels.map((v) => 90 + v * 0.4);
  const { detail } = scores(outdoors(3, { x: 0, width: 100 }), now);
  expect(detail).toBeGreaterThan(0.7);
});
