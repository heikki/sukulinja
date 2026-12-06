import type { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { memoryAstia } from '@/server/books/testing';
import { openCitations } from '@/server/citations';
import { openDb } from '@/server/common/database/db';
import { parseGedcom } from '@/server/gedcom/parser';
import { importGedcom } from '@/server/import/gedcom';
import { createNotes } from '@/server/notes/notes';

import { createPersonDetails } from './person-details';

// Facts and names never read the pins.
const SCANS = openCitations(join(tmpdir(), 'person-details-unread'), {
  astia: memoryAstia({}),
  datasets: async () => await Promise.resolve([])
});

function detailsOf(db: Database) {
  return createPersonDetails(
    db,
    SCANS.forDataset(db),
    createNotes(db, () => undefined)
  );
}

const RIPPI =
  'https://www.myheritage.fi/research/collection-10509/x?itemId=1&action=showRecord';

const GEDCOM = [
  '0 @S1@ SOUR',
  '1 TITL Suomalaiset rippi- ja lastenkirjat, 1657-1915',
  '0 @I1@ INDI',
  '1 NAME Matti /Esimerkki/',
  '1 SEX M',
  '1 NOTE Lehdessä 1913',
  '1 DEAT',
  '2 DATE 1820',
  '1 BIRT',
  '2 DATE 1757',
  '2 PLAC Pitäjä',
  '2 NOTE Kotona',
  '1 RESI',
  '2 DATE BET 1794 AND 1808',
  '2 ADDR',
  '3 ADR1 No. 3, Kylämaa, Pitäjä',
  '1 SOUR Family bible',
  '1 SOUR @S1@',
  `2 PAGE ${RIPPI}`,
  '2 DATA',
  '3 TEXT Matti EsimerkkiKirja: Rippikirja, 1794 - 1808Sivu: 139',
  '0 @I2@ INDI',
  '1 NAME Liisa /Malli/',
  '0 @F1@ FAM',
  '1 HUSB @I1@',
  '1 WIFE @I2@',
  '1 MARR',
  '2 DATE 1780',
  ''
].join('\n');

test('serves facts in date order, and the Citations', () => {
  const db = openDb(':memory:');
  importGedcom(db, parseGedcom(GEDCOM), () => null);
  const { citations, ...details } = detailsOf(db)(1)!;
  expect(citations.map((c) => c.id)).toEqual([2, 1]);
  expect(details).toEqual({
    id: 1,
    name: 'Matti Esimerkki',
    sex: 'M',
    photos: [],
    notes: [
      { id: 2, factId: null, text: 'Lehdessä 1913', shared: false },
      { id: 1, factId: 2, text: 'Kotona', shared: false }
    ],
    marriages: [{ familyId: 1, spouse: 'Liisa Malli' }],
    facts: [
      {
        id: 2,
        familyId: null,
        type: null,
        tag: 'BIRT',
        date: '1757',
        place: 'Pitäjä',
        address: null,
        value: null,
        spouse: null
      },
      {
        id: 4,
        familyId: 1,
        type: null,
        tag: 'MARR',
        date: '1780',
        place: null,
        address: null,
        value: null,
        spouse: 'Liisa Malli'
      },
      {
        id: 3,
        familyId: null,
        type: null,
        tag: 'RESI',
        date: 'BET 1794 AND 1808',
        place: null,
        address: 'No. 3, Kylämaa, Pitäjä',
        value: null,
        spouse: null
      },
      {
        id: 1,
        familyId: null,
        type: null,
        tag: 'DEAT',
        date: '1820',
        place: null,
        address: null,
        value: null,
        spouse: null
      }
    ]
  });
  expect(detailsOf(db)(99)).toBeNull();
});

test('serves birth and christening first and death last, whatever their dates', () => {
  const gedcom = [
    '0 @I1@ INDI',
    '1 NAME Matti /Esimerkki/',
    '1 BURI',
    '2 DATE 1820',
    '1 DEAT',
    '1 CHR',
    '1 RESI',
    '2 DATE 1750',
    '1 BIRT',
    '1 OCCU Torppari',
    ''
  ].join('\n');
  const db = openDb(':memory:');
  importGedcom(db, parseGedcom(gedcom), () => null);
  const tags = detailsOf(db)(1)?.facts.map((f) => f.tag);
  expect(tags).toEqual(['BIRT', 'CHR', 'RESI', 'OCCU', 'DEAT', 'BURI']);
});
