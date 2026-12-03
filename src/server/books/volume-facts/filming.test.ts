// Tests the pins that a filming of a Volume leaves out. Each kind of pin on an
// Image is tested against its own filming and the filming after a Re-scan.

import { describe, expect, test } from 'bun:test';

import { fileId } from '@/server/books/astia/memory-astia';

import { leavesOut, split, splitVolume } from './filming';
import type { Filming } from './filming';
import type { Pins } from './types';

// Volume v with ten Images in the first filming, and with eight after a new
// scan.
const FIRST: Filming = {
  volumeId: 'v',
  files: Array.from({ length: 10 }, (_, i) => fileId('v', i + 1, 'full'))
};
const RESCANNED: Filming = {
  volumeId: 'v',
  files: Array.from({ length: 8 }, (_, i) => fileId('v', i + 1, 'full', 2))
};

interface Place {
  where: string;
  at: { image?: number; fileId?: string };
  // True when each filming keeps a pin saved there.
  kept: { first: boolean; rescanned: boolean };
}

const PLACES: Place[] = [
  {
    where: 'on Image 4 of the first filming',
    at: { image: 4, fileId: 'v-f4' },
    kept: { first: true, rescanned: false }
  },
  {
    // After the eight Images of the new scan.
    where: 'on Image 9 of the first filming',
    at: { image: 9, fileId: 'v-f9' },
    kept: { first: true, rescanned: false }
  },
  {
    where: "on Image 4, with Image 5's file id",
    at: { image: 4, fileId: 'v-f5' },
    kept: { first: false, rescanned: false }
  },
  {
    where: 'on Image 4 of the re-scan',
    at: { image: 4, fileId: 'v-2-f4' },
    kept: { first: false, rescanned: true }
  },
  {
    where: 'on Image 4, saved before file ids',
    at: { image: 4 },
    kept: { first: true, rescanned: true }
  },
  {
    where: 'in the Volume alone',
    at: {},
    kept: { first: true, rescanned: true }
  }
];

// Every kind of pin, saved at `at`. Page pins and Record pins belong to a
// Volume. The other pins name their Volume.
function pinsAt(at: { image?: number; fileId?: string }) {
  return {
    'Page pin': { pages: [7], by: 'hand' as const, ...at },
    'Record pin': { record: 70, by: 'hand' as const, ...at },
    'Reference pin': { volumeId: 'v', volume: 'V', ...at },
    'Link': { volumeId: 'v', volume: 'V', by: 'vision' as const, ...at }
  };
}

const ON_IMAGE_ONLY = new Set(['Page pin', 'Record pin']);

const cases = PLACES.flatMap(({ where, at, kept }) =>
  Object.entries(pinsAt(at))
    .filter(([kind]) => at.image !== undefined || !ON_IMAGE_ONLY.has(kind))
    .flatMap(([kind, pin]) =>
      (['first', 'rescanned'] as const).map((filming) => ({
        kind,
        where,
        filming,
        pin,
        kept: kept[filming]
      }))
    )
);

const FILMING = { first: FIRST, rescanned: RESCANNED };

describe('pins × filming', () => {
  test.each(cases)(
    'a $kind $where, on the $filming filming',
    ({ filming, pin, kept }) => {
      expect(split(FILMING[filming], [pin])).toEqual(
        kept ? { current: [pin], stale: [] } : { current: [], stale: [pin] }
      );
      if ('volumeId' in pin) {
        expect(leavesOut(FILMING[filming], pin)).toBe(!kept);
      }
    }
  );
});

test("a filming says nothing of another Volume's pins", () => {
  const pin = { volumeId: 'w', volume: 'W', image: 4, fileId: 'w-f4' };
  expect(leavesOut(RESCANNED, pin)).toBe(false);
});

test("a Volume's own Page and Record pins split together", () => {
  const page = { image: 4, pages: [7], fileId: 'v-f4' };
  const newPage = { image: 5, pages: [9], fileId: 'v-2-f5' };
  const record = { record: 70, image: 6, fileId: 'v-f6' };
  const pins: Pins = {
    volumes: {
      v: { pages: [page, newPage], records: [record] },
      w: { pages: [{ image: 4, pages: [7], fileId: 'w-f4' }] }
    },
    references: {}
  };
  expect(splitVolume(RESCANNED, pins)).toEqual({
    current: { pages: [newPage], records: [] },
    stale: { pages: [page], records: [record] }
  });
  expect(splitVolume({ volumeId: 'x', files: [] }, pins)).toEqual({
    current: { pages: [], records: [] },
    stale: { pages: [], records: [] }
  });
});
