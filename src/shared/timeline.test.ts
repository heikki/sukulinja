import { describe, expect, test } from 'bun:test';

import { canMove, placeByDate, timelineOf } from './timeline';

// 1 is from 1947, 2 has no date, 3 is "about 1950", 4 is from 1956, and 5 is
// from 1945–1956.
const ORDER = [
  { id: 1, date: '1947' },
  { id: 2, date: null },
  { id: 3, date: 'ABT 1950' },
  { id: 4, date: '1956' },
  { id: 5, date: 'BET 1945 AND 1956' }
];

describe('canMove', () => {
  test('lets a Photo with no date go anywhere', () => {
    for (let to = 0; to <= 4; to += 1) expect(canMove(ORDER, 2, to)).toBe(true);
  });

  test('keeps a dated Photo between the dates around it', () => {
    // Without 3: 1947, –, 1956, 1945–1955. "About 1950" must come after 1947
    // and before 1956.
    expect(canMove(ORDER, 3, 0)).toBe(false);
    expect(canMove(ORDER, 3, 1)).toBe(true);
    expect(canMove(ORDER, 3, 2)).toBe(true);
    expect(canMove(ORDER, 3, 3)).toBe(false);
  });

  test('lets overlapping dates change places', () => {
    // Without 5: 1947, –, about 1950, 1956. 1945–1956 overlaps them all.
    for (let to = 0; to <= 4; to += 1) expect(canMove(ORDER, 5, to)).toBe(true);
  });
});

describe('placeByDate', () => {
  test('leaves a Photo where it is when its date allows it', () => {
    expect(placeByDate(ORDER, 2, '1950')).toEqual([1, 2, 3, 4, 5]);
  });

  test('moves a Photo to the nearest place that its date allows', () => {
    expect(placeByDate(ORDER, 2, '1960')).toEqual([1, 3, 4, 5, 2]);
    expect(placeByDate(ORDER, 4, '1900')).toEqual([4, 1, 2, 3, 5]);
  });

  test('lets a Photo with no date stay', () => {
    expect(placeByDate(ORDER, 4, null)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('timelineOf', () => {
  test('keeps the order of the links, and sorts the dated Photos among themselves', () => {
    const rows = [
      { id: 1, date: null },
      { id: 2, date: '1960' },
      { id: 3, date: null },
      { id: 4, date: '1950' }
    ];
    // One holder has 3 before 1, the other has 2 before 4. But 2 is from 1960
    // and 4 from 1950, so they change places.
    expect(
      timelineOf(rows, [
        [3, 1],
        [2, 4]
      ])
    ).toEqual([4, 3, 1, 2]);
  });

  test('still gives each Photo a place when the links disagree', () => {
    const rows = [1, 2, 3].map((id) => ({ id, date: null }));
    expect(
      timelineOf(rows, [
        [1, 2],
        [2, 1]
      ])
    ).toEqual([3, 1, 2]);
  });
});
