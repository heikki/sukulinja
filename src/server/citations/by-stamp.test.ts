import { expect, test } from 'bun:test';

import { byStamp, keyedByStamp } from './by-stamp';

// Each call makes the next number. The first `fails` calls fail.
function counter(fails = 0) {
  let made = 0;
  async function make() {
    made += 1;
    if (made <= fails) throw new Error('Astia failed.');
    return await Promise.resolve(made);
  }
  return { made: () => made, make };
}

test('the same stamp shares one result, and a new stamp makes it again', async () => {
  const kept = byStamp<number>();
  const { made, make } = counter();
  expect(await Promise.all([kept.get('a', make), kept.get('a', make)])).toEqual(
    [1, 1]
  );
  expect(await kept.get('b', make)).toBe(2);
  expect(made()).toBe(2);
});

test('the helper drops a failed result', async () => {
  const kept = byStamp<number>();
  const { make } = counter(1);
  expect(await kept.get('a', make).catch(() => 'failed')).toBe('failed');
  expect(await kept.get('a', make)).toBe(2);
});

test('a forget makes the result again with the same stamp', async () => {
  const kept = byStamp<number>();
  const { make } = counter();
  expect(await kept.get('a', make)).toBe(1);
  kept.forget();
  expect(await kept.get('a', make)).toBe(2);
});

test('a late failure does not drop the newer result', async () => {
  const kept = byStamp<string>();
  const late = Promise.withResolvers<string>();
  const old = kept.get('a', async () => await late.promise);
  expect(await kept.get('b', async () => await Promise.resolve('new'))).toBe(
    'new'
  );
  late.reject(new Error('Astia failed.'));
  expect(await old.catch(() => 'failed')).toBe('failed');
  expect(await kept.get('b', async () => await Promise.resolve('again'))).toBe(
    'new'
  );
});

function answer(v: string) {
  return async () => await Promise.resolve(v);
}

test('each key keeps its own result', async () => {
  const kept = keyedByStamp<string, string>();
  expect(await kept.get('x', 's', answer('x1'))).toBe('x1');
  expect(await kept.get('y', 's', answer('y1'))).toBe('y1');
  expect(await kept.get('x', 's', answer('x2'))).toBe('x1');
});
