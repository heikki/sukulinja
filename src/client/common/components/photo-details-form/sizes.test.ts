import { expect, test } from 'bun:test';

import { fileSize, pixelSize } from './sizes';

test('gives the size of a picture in pixels', () => {
  expect(pixelSize({ width: 1360, height: 960 })).toBe('1360 × 960 px');
});

test('gives the size of a file in B, kB or MB', () => {
  expect(fileSize(512)).toBe('512 B');
  expect(fileSize(849_600)).toBe('850 kB');
  expect(fileSize(2_412_000)).toBe('2.4 MB');
  expect(fileSize(15_600_000)).toBe('16 MB');
});
