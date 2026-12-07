import { expect, test } from 'bun:test';

import type { Box, LinkTarget, VolumeCitation } from '@/shared/types';

import {
  boxOf,
  citedImages,
  entriesOn,
  groupCitations,
  imageOf
} from './citations';

const BOX: Box = { left: 0, top: 0.5, width: 1, height: 0.05 };

function marked(image: number, box?: Box): LinkTarget {
  return box === undefined
    ? { precision: 'image', image, certainty: 'hand' }
    : { precision: 'entry', image, box, certainty: 'hand' };
}

function vision(image: number, box = BOX): LinkTarget {
  return { precision: 'entry', image, box, certainty: 'match' };
}

function estimated(image: number, from: 'pins' | 'numbering'): LinkTarget {
  return { precision: 'image', image, certainty: 'estimated', from };
}

const VOLUME: LinkTarget = { precision: 'volume', certainty: 'estimated' };

// A row with its Link at `target`. It shares a Conversion with the rows of the
// same recordKey.
function row(
  personId: number,
  target: LinkTarget,
  recordKey = `citation ${personId * 10}`
): VolumeCitation {
  return {
    personId,
    citation: {
      id: personId * 10,
      source: null,
      reference: 'Juva · Pää- ja rippikirjat 1790–1796 · p. 12',
      entry: 'p. 12',
      referenceEntry: 'p. 12',
      page: null,
      record: null,
      text: null,
      churchBook: true,
      recordKey,
      citedPage: 12,
      cited: null,
      supports: [],
      entryId: null,
      event: null,
      fields: null,
      role: null
    },
    link: {
      volumeId: 'v1',
      volume: 'I Aa:5',
      url: 'astia/1',
      archive: 'Juvan seurakunnan arkisto',
      ...target
    }
  };
}

const NAMES: Record<number, string> = {
  1: 'Matti',
  2: 'Liisa',
  3: 'Anna',
  4: 'Juho',
  5: 'Kaisa',
  6: 'Pekka'
};

function nameOf(r: VolumeCitation) {
  return NAMES[r.personId]!;
}

function shown(rows: VolumeCitation[], image: number) {
  return groupCitations(rows, image, nameOf).map((g) => ({
    label: g.label,
    people: g.rows.map(nameOf)
  }));
}

test("groups the Image's rows by who says so", () => {
  const rows = [
    row(1, estimated(7, 'pins')),
    row(2, marked(7)),
    row(3, estimated(7, 'numbering')),
    row(4, vision(8)),
    row(5, VOLUME),
    row(6, vision(7)),
    row(7, { precision: 'volume', certainty: 'hand' })
  ];
  expect(shown(rows, 7)).toEqual([
    { label: null, people: ['Liisa'] },
    { label: 'Matches', people: ['Pekka'] },
    { label: 'Estimates', people: ['Anna', 'Matti'] }
  ]);
  expect(shown(rows, 8)).toEqual([{ label: 'Matches', people: ['Juho'] }]);
});

test('lists Conversions of the entry before Conversions of only the Image', () => {
  const rows = [row(1, marked(7)), row(2, marked(7, BOX)), row(3, vision(7))];
  expect(shown(rows, 7)).toEqual([
    { label: null, people: ['Liisa', 'Matti'] },
    { label: 'Matches', people: ['Anna'] }
  ]);
});

test('lists entries in the order written on the Image', () => {
  function at(top: number) {
    return { left: 0, top, width: 1, height: 0.05 };
  }
  const rows = [
    row(1, vision(7, at(0.6))),
    row(2, marked(7)),
    row(3, vision(7, at(0.2)))
  ];
  expect(shown(rows, 7)).toEqual([
    { label: null, people: ['Liisa'] },
    { label: 'Matches', people: ['Anna', 'Matti'] }
  ]);
});

test('lists the people of an entry in the order of their Roles', () => {
  const box = { left: 0.1, top: 0.4, width: 0.3, height: 0.03 };
  function inRole(personId: number, role: string | null) {
    const r = row(personId, vision(7, box), 'record 500');
    return { ...r, citation: { ...r.citation, event: 'CHR' as const, role } };
  }
  const rows = [
    inRole(3, 'MOTH'),
    inRole(6, null),
    inRole(1, 'CHIL'),
    inRole(4, 'FATH')
  ];
  expect(shown(rows, 7)).toEqual([
    { label: 'Matches', people: ['Matti', 'Juho', 'Anna', 'Pekka'] }
  ]);
});

test('marks one entry per record on the Image, shared by those citing it', () => {
  const box = { left: 0.1, top: 0.4, width: 0.3, height: 0.03 };
  const other = { ...box, top: 0.6 };
  const rows = [
    row(1, vision(7, box), 'record 500'),
    row(2, vision(7, box), 'record 500'),
    row(3, vision(7, other)),
    row(4, vision(8, box)),
    row(5, marked(7))
  ];
  expect(
    entriesOn(rows, 7).map((e) => ({ box: e.box, people: e.rows.map(nameOf) }))
  ).toEqual([
    { box, people: ['Matti', 'Liisa'] },
    { box: other, people: ['Anna'] }
  ]);
});

test('two records with Boxes alike are two entries', () => {
  const rows = [row(1, vision(7)), row(2, vision(7))];
  expect(entriesOn(rows, 7).map((e) => e.rows.map(nameOf))).toEqual([
    ['Matti'],
    ['Liisa']
  ]);
});

test('a Box and an Image are there only as far down as the Link points', () => {
  expect(boxOf(row(1, vision(7)))).toEqual(BOX);
  expect(boxOf(row(1, marked(7)))).toBeNull();
  expect(imageOf(row(1, marked(7)))).toBe(7);
  expect(imageOf(row(1, VOLUME))).toBeNull();
  const boxed: LinkTarget = {
    precision: 'image',
    image: 7,
    // @ts-expect-error: a Box only at the entry
    box: BOX,
    certainty: 'hand'
  };
  const imaged: LinkTarget = {
    precision: 'volume',
    // @ts-expect-error: no Image on a Volume Link
    image: 7,
    certainty: 'estimated'
  };
  // @ts-expect-error: the vision model only pins an entry
  const vague: LinkTarget = {
    precision: 'image',
    image: 7,
    certainty: 'match'
  };
  expect([boxed, imaged, vague]).toHaveLength(3);
});

test('the cited Images are those any row links, in order, each once', () => {
  const rows = [
    row(1, marked(12)),
    row(2, vision(3)),
    row(3, estimated(12, 'pins')),
    row(4, VOLUME)
  ];
  expect(citedImages(rows)).toEqual([3, 12]);
});

test('reads the entries of a spread row by row, each row from the left', () => {
  function at(left: number, top: number) {
    return { left, top, width: 0.4, height: 0.05 };
  }
  const rows = [
    row(1, vision(7, at(0.5, 0.42))),
    row(2, vision(7, at(0.05, 0.6))),
    row(3, vision(7, at(0.5, 0.2))),
    row(4, vision(7, at(0.05, 0.4))),
    row(5, vision(7, at(0.05, 0.21)))
  ];
  expect(shown(rows, 7)).toEqual([
    { label: 'Matches', people: ['Kaisa', 'Anna', 'Juho', 'Matti', 'Liisa'] }
  ]);
});
