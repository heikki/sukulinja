import { expect, test } from 'bun:test';

import type { ChangeWhat } from '@/shared/types';

import { replaces } from './combine';

function detail(did: 'title' | 'origin', was: string | null, now: string) {
  return { kind: 'photo', did, photo: 'a.jpg', was, now } as const;
}

test('the edits of a title of a Photo combine, from the last value', () => {
  expect(replaces(detail('title', null, 'A'), detail('title', 'A', 'B'))).toBe(
    true
  );
  expect(replaces(detail('title', null, 'A'), detail('title', 'X', 'B'))).toBe(
    false
  );
});

test('an Origin, a replace and an add of a Photo stay separate Changes', () => {
  expect(
    replaces(detail('origin', null, 'A'), detail('origin', 'A', 'B'))
  ).toBe(false);
  const replace: ChangeWhat = {
    kind: 'photo',
    did: 'replace',
    photo: 'b.jpg',
    was: 'a.jpg'
  };
  expect(replaces(replace, replace)).toBe(false);
  const add: ChangeWhat = { kind: 'photo', did: 'add', photo: 'a.jpg' };
  expect(replaces(add, add)).toBe(false);
});
