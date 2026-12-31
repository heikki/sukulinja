import { expect, test } from 'bun:test';

import { sameThing } from './detail';
import { register, SAME, SURE } from './register';
import type { Gray } from './register';
import { scene, shot } from './testing';

type World = (x: number, y: number) => number;
interface Frame {
  x: number;
  width: number;
}

const WHOLE = { x: 0, width: 100 };

function picture(gray: Gray) {
  return { gray, size: { width: gray.width, height: gray.height } };
}

function photo(world: World, frame: Frame = WHOLE) {
  return picture(shot(world, { ...frame, y: 0, height: 100 }, 3));
}

// A photo with a light sky and a dark ground, and with its own details.
function outdoors(seed: number): World {
  const details = scene(seed);
  return (x, y) => 190 - 1.2 * y + 0.5 * (details(x, y) - 128);
}

// A faded print with a white border.
function print(seed: number): World {
  const details = scene(seed);
  return (x, y) => {
    const inside = x > 6 && x < 94 && y > 6 && y < 94;
    return inside ? 90 + 0.2 * details(x, y) : 240;
  };
}

function compare(
  old: ReturnType<typeof picture>,
  now: ReturnType<typeof picture>
) {
  const found = register(old.gray, old.size, now.gray, now.size)!;
  return { score: found.score, same: sameThing(old, now, found.fit) };
}

test('two pictures with only the same light and dark areas are different', () => {
  const { score, same } = compare(photo(outdoors(3)), photo(outdoors(8)));
  expect(score).toBeGreaterThan(SAME);
  expect(same).toBe('no');
});

test('two pictures with only the same white border are different', () => {
  const { score, same } = compare(photo(print(3)), photo(print(8)));
  expect(score).toBeGreaterThan(SURE);
  expect(same).toBe('no');
});

test('the same picture with another crop and faded colours is the same', () => {
  const now = photo(outdoors(3), { x: 5, width: 90 });
  now.gray.pixels = now.gray.pixels.map((v) => 90 + v * 0.4);
  expect(compare(photo(outdoors(3)), now).same).toBe('yes');
});

test('a soft picture with other grain in each scan is not a different one', () => {
  // Waves with no small details, and grain that is different in each scan.
  function scan(start: number) {
    let seed = start;
    return photo((x, y) => {
      seed = (seed * 16807) % 2147483647;
      const grain = (seed / 2147483647 - 0.5) * 60;
      return 128 + 50 * Math.sin(x / 17) + 50 * Math.cos(y / 23) + grain;
    });
  }
  expect(compare(scan(11), scan(77)).same).toBe('unknown');
});

test('a page with a blank middle is not a different picture', () => {
  const details = scene(3);
  function page(x: number, y: number) {
    return x > 9 && x < 91 && y > 9 && y < 91 ? 230 : details(x, y);
  }
  const { same } = compare(photo(page), photo(page, { x: 3, width: 94 }));
  expect(same).toBe('unknown');
});
