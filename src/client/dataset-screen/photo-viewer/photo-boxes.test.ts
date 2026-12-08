import { expect, test } from 'bun:test';

import {
  boxedOn,
  captionOrder,
  fileSize,
  newTagBox,
  photoBoxes,
  pixelSize
} from './photo-boxes';

const BOX = { left: 10, top: 20, width: 30, height: 40 };
const PEOPLE = [
  { personId: 1, box: BOX },
  { personId: 2, box: null },
  { personId: 3, box: BOX }
];

test("boxes the people marked on the Photo, the Selected person's marked", () => {
  expect(photoBoxes(PEOPLE, 3)).toEqual([
    { key: '1', box: BOX, marked: false },
    { key: '3', box: BOX, marked: true }
  ]);
});

test('a pending Tag gives way to its handles, and one taken back is faint', () => {
  expect(photoBoxes(PEOPLE, 1, { pending: 3, removing: null })).toEqual([
    { key: '1', box: BOX, marked: true }
  ]);
  expect(photoBoxes(PEOPLE, null, { pending: null, removing: 3 })).toEqual([
    { key: '1', box: BOX, marked: false },
    { key: '3', box: BOX, marked: true, faint: true }
  ]);
});

test("a new Tag's Box is square on its own, else as big as the others", () => {
  const size = { width: 1000, height: 500 };
  expect(newTagBox({ x: 500, y: 250 }, [], size)).toEqual({
    left: 463,
    top: 213,
    width: 75,
    height: 75
  });
  expect(newTagBox({ x: 0, y: 0 }, [BOX], size)).toEqual({
    left: 0,
    top: 0,
    width: 30,
    height: 40
  });
});

test('those marked on the Photo are not tagged there again', () => {
  expect([...boxedOn(PEOPLE)]).toEqual([1, 3]);
});

function at(left: number, top: number) {
  return { left, top, width: 10, height: 10 };
}

test('reads the Boxes like a caption: the top row first, each from the left', () => {
  const people = [
    { personId: 1, box: at(50, 42) },
    { personId: 2, box: null },
    { personId: 3, box: at(80, 0) },
    { personId: 4, box: at(10, 45) },
    { personId: 5, box: at(40, 4) }
  ];
  expect(captionOrder(people).map((p) => p.personId)).toEqual([5, 3, 4, 1]);
});

test('a Box goes by its nearest Box in the row, not by the whole row', () => {
  // Box 4 sits level with Box 3, its neighbour, though the row starts higher.
  // Box 5 is under Box 1, so it starts the next row.
  const people = [
    { personId: 1, box: at(0, 0) },
    { personId: 2, box: at(20, 3) },
    { personId: 3, box: at(40, 6) },
    { personId: 4, box: at(60, 9) },
    { personId: 5, box: at(2, 12) }
  ];
  expect(captionOrder(people).map((p) => p.personId)).toEqual([1, 2, 3, 4, 5]);
});

test('Boxes that only touch at their edges are in different rows', () => {
  const apart = [
    { personId: 1, box: at(10, 7) },
    { personId: 2, box: at(50, 0) }
  ];
  expect(captionOrder(apart).map((p) => p.personId)).toEqual([2, 1]);
});

test('gives the size of a picture in pixels', () => {
  expect(pixelSize({ width: 1360, height: 960 })).toBe('1360 × 960 px');
});

test('gives the size of a file in B, kB or MB', () => {
  expect(fileSize(512)).toBe('512 B');
  expect(fileSize(849_600)).toBe('850 kB');
  expect(fileSize(2_412_000)).toBe('2.4 MB');
  expect(fileSize(15_600_000)).toBe('16 MB');
});
