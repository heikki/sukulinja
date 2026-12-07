// Tests the title and the description that an import gives a Photo
// (ADR-0045).

import { expect, test } from 'bun:test';

import { openDb } from '@/server/common/database/db';
import { parseGedcom } from '@/server/gedcom/parser';

import { importGedcom } from './gedcom';

function importText(lines: string[]) {
  const db = openDb(':memory:');
  const stats = importGedcom(db, parseGedcom(lines.join('\n')), (p) => p);
  return { db, stats };
}

test('gives a Photo the TITL and NOTEs of its OBJE, with or without a link', () => {
  const { db, stats } = importText([
    '0 @I1@ INDI',
    '1 OBJE @O1@',
    '2 TITL Sauna',
    '1 OBJE',
    '2 FILE mh.jpg',
    '3 FORM jpg',
    '2 TITL Hilman 50v',
    '0 @I2@ INDI',
    '1 OBJE @O1@',
    '2 TITL Toinen nimi',
    '0 @N1@ SNOTE Jaettu',
    '0 @O1@ OBJE',
    '1 FILE sauna.jpg',
    '2 FORM image/jpeg',
    '1 NOTE Kesä 1950',
    '1 SNOTE @N1@',
    '0 @O2@ OBJE',
    '1 FILE talo.jpg',
    '2 FORM image/jpeg',
    '2 TITL Talo',
    '1 NOTE Mummola',
    '0 TRLR'
  ]);
  expect(stats.unstored).toEqual([]);
  // The title of the first link stays.
  expect(
    db
      .query('SELECT file_path, title, description FROM media ORDER BY id')
      .all()
  ).toEqual([
    {
      file_path: 'sauna.jpg',
      title: 'Sauna',
      description: 'Kesä 1950\n\nJaettu'
    },
    { file_path: 'mh.jpg', title: 'Hilman 50v', description: null },
    { file_path: 'talo.jpg', title: 'Talo', description: 'Mummola' }
  ]);
});
