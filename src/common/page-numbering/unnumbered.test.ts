import { expect, test } from 'bun:test';

import { skippedRuns, skipping, splitSkips } from './unnumbered';

test('Images without a page number are left out of the counting', () => {
  const s = skipping(
    [
      { image: 2, pages: [] },
      { image: 5, pages: [3] },
      { image: 3, pages: [] }
    ],
    10
  );
  expect(s.skipped).toEqual([2, 3]);
  expect(s.pins).toEqual([{ image: 3, pages: [3] }]);
  expect(s.images).toBe(8);
  expect([1, 2, 3, 4].map((i) => s.image(i))).toEqual([1, 4, 5, 6]);
});

test('two Images without a page number skip those between, unless a pin is there', () => {
  expect(
    skippedRuns([
      { image: 3, pages: [] },
      { image: 9, pages: [] },
      { image: 12, pages: [5] },
      { image: 15, pages: [] },
      { image: 20, pages: [] },
      { image: 22, pages: [8] },
      { image: 30, pages: [] }
    ])
  ).toEqual([
    { from: 3, to: 9 },
    { from: 15, to: 20 },
    { from: 30, to: 30 }
  ]);
  expect(
    skipping(
      [
        { image: 2, pages: [] },
        { image: 5, pages: [] }
      ],
      10
    )
  ).toMatchObject({ skipped: [2, 3, 4, 5], images: 6 });
});

test('a skip kept alone skips only its own Image', () => {
  expect(
    skippedRuns([
      { image: 3, pages: [] },
      { image: 9, pages: [], alone: true },
      { image: 14, pages: [] }
    ])
  ).toEqual([
    { from: 3, to: 3 },
    { from: 9, to: 9 },
    { from: 14, to: 14 }
  ]);
});

test('a page set in a run splits it, the rest either side still skipped', () => {
  const pins = [
    { image: 3, pages: [] },
    { image: 9, pages: [] }
  ];
  expect(splitSkips(pins, 6)).toEqual([5, 7]);
  expect(splitSkips(pins, 3)).toEqual([4]);
  expect(splitSkips(pins, 4)).toEqual([5]);
  expect(splitSkips(pins, 10)).toEqual([]);
});
