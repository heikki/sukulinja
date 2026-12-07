import { expect, test } from 'bun:test';

import { emptyReport } from './run';
import { syncLines } from './words';

test('each kind of change gets its own line', () => {
  const report = emptyReport('toinen');
  report.names = 1;
  report.facts.changed = 5;
  report.photos.added = 2;
  expect(syncLines(report)).toEqual([
    'rename 1 person',
    'change 5 Facts',
    'add 2 Photos'
  ]);
});

test('a sync with no change gives no lines', () => {
  expect(syncLines(emptyReport('toinen'))).toEqual([]);
});
