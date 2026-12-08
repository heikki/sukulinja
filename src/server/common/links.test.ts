import { expect, test } from 'bun:test';

import { openCommand } from './links';

test('only Safari on macOS gets its own command', () => {
  const url = 'https://example.org/a';
  expect(openCommand(url, 'safari', 'darwin')).toEqual([
    'open',
    '-a',
    'Safari',
    url
  ]);
  expect(openCommand(url, 'safari', 'linux')).toBeNull();
  expect(openCommand(url, 'default', 'darwin')).toBeNull();
});
