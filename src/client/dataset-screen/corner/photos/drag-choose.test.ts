import { expect, test } from 'bun:test';

import { chosenByDrag, isDrag, rectOf } from './drag-choose';

function box(left: number, top: number) {
  return { left, top, right: left + 10, bottom: top + 10 };
}

const PHOTOS = [
  { id: 1, box: box(0, 0) },
  { id: 2, box: box(20, 0) },
  { id: 3, box: box(0, 20) }
];

test('a small move is a click, and a longer move is a drag', () => {
  expect(isDrag({ x: 0, y: 0 }, { x: 2, y: 2 })).toBe(false);
  expect(isDrag({ x: 0, y: 0 }, { x: 4, y: 0 })).toBe(true);
});

test('a drag chooses the Photos that it touches, and keeps the Photos chosen before', () => {
  const rect = rectOf({ x: 25, y: 5 }, { x: 5, y: 8 });
  expect(rect).toEqual({ left: 5, top: 5, right: 25, bottom: 8 });
  expect([...chosenByDrag(new Set([3]), rect, PHOTOS)]).toEqual([3, 1, 2]);
});

test('a drag in the gaps chooses no Photo', () => {
  const rect = rectOf({ x: 12, y: 12 }, { x: 18, y: 18 });
  expect(chosenByDrag(new Set(), rect, PHOTOS).size).toBe(0);
});
