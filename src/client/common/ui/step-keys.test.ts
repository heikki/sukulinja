import { expect, test } from 'bun:test';

import { indexAfter, moveOf } from './step-keys';

function key(k: string, shiftKey = false) {
  return { key: k, shiftKey };
}

test('arrows move one, with Shift ten, and Home and End go to the ends', () => {
  expect(moveOf(key('ArrowLeft'))).toBe(-1);
  expect(moveOf(key('ArrowRight'))).toBe(1);
  expect(moveOf(key('ArrowLeft', true))).toBe(-10);
  expect(moveOf(key('ArrowRight', true))).toBe(10);
  expect(moveOf(key('Home'))).toBe('first');
  expect(moveOf(key('End'))).toBe('last');
  expect(moveOf(key('ArrowUp'))).toBeNull();
});

test('a move of ten stops at either end', () => {
  expect(indexAfter(10, 2, 30)).toBe(12);
  expect(indexAfter(-10, 4, 30)).toBe(0);
  expect(indexAfter(10, 25, 30)).toBe(29);
});

test('a move has no target at the end it goes to, or in an empty list', () => {
  expect(indexAfter('first', 0, 30)).toBeNull();
  expect(indexAfter(-10, 0, 30)).toBeNull();
  expect(indexAfter('last', 29, 30)).toBeNull();
  expect(indexAfter(1, 29, 30)).toBeNull();
  expect(indexAfter('first', 0, 0)).toBeNull();
});
