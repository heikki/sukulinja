import { expect, test } from 'bun:test';

import { capDrop, clearDrop, folderName } from './helpers';

const GB = 1024 ** 3;

test('Clear drops everything, an empty cache nothing', () => {
  expect(clearDrop({ used: 12 * GB, kept: 0 })).toEqual({
    kind: 'clear',
    bytes: 12 * GB,
    kept: 0
  });
  // The kept data of Offloaded Volumes stays.
  expect(clearDrop({ used: 12 * GB, kept: 2 * GB })).toEqual({
    kind: 'clear',
    bytes: 10 * GB,
    kept: 2 * GB
  });
  expect(clearDrop({ used: 2 * GB, kept: 2 * GB })).toBeNull();
  expect(clearDrop({ used: 0, kept: 0 })).toBeNull();
});

test('a cap below the space used drops the difference', () => {
  expect(capDrop(32 * GB, 5 * GB)).toEqual({
    kind: 'cap',
    cap: 5 * GB,
    bytes: 27 * GB
  });
  expect(capDrop(3 * GB, 5 * GB)).toBeNull();
  expect(capDrop(5 * GB, 5 * GB)).toBeNull();
});

test('names a folder by its drive and its own name', () => {
  expect(folderName('/Volumes/Crucial X10/Sukupolku/Volumes')).toBe(
    'Crucial X10 › Volumes'
  );
  expect(folderName('/Volumes/Crucial X10')).toBe('Crucial X10');
  expect(folderName('/Users/heikki/Offload/')).toBe('Offload');
});
