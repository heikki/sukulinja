import { expect, test } from 'bun:test';

import { openDb } from '@/server/common/database/db';
import { parseGedcom } from '@/server/gedcom/parser';
import { importGedcom } from '@/server/import/gedcom';

import { createTree } from './tree';

// A matcher for any number, such as a new id.
const anyNumber: unknown = expect.any(Number);

const GEDCOM = [
  '0 @I1@ INDI',
  '1 NAME Matti /esimerkki/',
  '1 SEX M',
  '1 BIRT',
  '2 DATE ABT 1757',
  '1 DEAT',
  '2 DATE 12 MAR 1820',
  '1 OBJE',
  '2 FILE first.jpg',
  '1 OBJE',
  '2 FILE primary.jpg',
  '3 CROP',
  '4 TOP 1',
  '4 LEFT 2',
  '4 WIDTH 3',
  '4 HEIGHT 4',
  '2 _PRIM Y',
  '0 @I2@ INDI',
  '1 NAME Anna /Aho/',
  '1 SEX F',
  '1 OBJE',
  '2 FILE half-cropped.jpg',
  '3 CROP',
  '4 TOP 1',
  '4 LEFT 2',
  '1 OBJE',
  '2 FILE second.jpg',
  '1 BURI',
  '2 DATE 1830',
  '0 @I3@ INDI',
  '1 NAME Liisa /Esimerkki/',
  '0 @I4@ INDI',
  '1 NAME Juho /Esimerkki/',
  '1 DEAT Y',
  '0 @F1@ FAM',
  '1 HUSB @I1@',
  '1 WIFE @I2@',
  '1 CHIL @I4@',
  '1 CHIL @I3@'
].join('\n');

function tree() {
  const db = openDb(':memory:');
  importGedcom(db, parseGedcom(GEDCOM), (path) => path);
  return createTree(db);
}

test('lists persons by surname, then given name, ignoring case', () => {
  expect(
    tree()
      .persons()
      .map((p) => p.given)
  ).toEqual(['Anna', 'Juho', 'Liisa', 'Matti']);
});

test('reads the years from dates as written', () => {
  const people = tree().persons();
  const matti = people.find((p) => p.given === 'Matti')!;
  expect(matti).toMatchObject({
    birth_date: 'ABT 1757',
    birth_year: 1757,
    death_date: '12 MAR 1820',
    death_year: 1820
  });
  const liisa = people.find((p) => p.given === 'Liisa')!;
  expect(liisa).toMatchObject({ birth_year: null, death_year: null });
});

test('has died with any death, burial or cremation, dated or not', () => {
  const died = new Map(
    tree()
      .persons()
      .map((p) => [p.given, p.died])
  );
  expect(died.get('Matti')).toBe(true);
  // A burial with no death.
  expect(died.get('Anna')).toBe(true);
  // "DEAT Y": a death with no date.
  expect(died.get('Juho')).toBe(true);
  expect(died.get('Liisa')).toBe(false);
});

test('takes the photo marked primary, else the first, with its crop', () => {
  const people = tree().persons();
  expect(people.find((p) => p.given === 'Matti')).toMatchObject({
    photo_path: 'primary.jpg',
    crop: { top: 1, left: 2, width: 3, height: 4 }
  });
  // A crop without all four sides counts as no crop.
  expect(people.find((p) => p.given === 'Anna')).toMatchObject({
    photo_path: 'half-cropped.jpg',
    crop: null
  });
  expect(people.find((p) => p.given === 'Liisa')).toMatchObject({
    photo_path: null,
    crop: null
  });
});

test('takes a photo with no Box only when no one has a Tag on it', () => {
  const db = openDb(':memory:');
  importGedcom(db, parseGedcom(GEDCOM), (path) => path);
  const t = createTree(db);
  const idOf = new Map(t.persons().map((p) => [p.given, p.id]));
  db.run(`INSERT INTO media (id, file_path, format) VALUES
    (90, 'funeral.jpg', 'image/jpeg'), (91, 'alone.jpg', 'image/jpeg')`);
  db.run(
    `INSERT INTO media_links (media_id, scope_type, scope_id, sort_order,
       crop_top, crop_left, crop_width, crop_height)
     VALUES (90, 'person', ?1, 0, NULL, NULL, NULL, NULL),
       (90, 'person', ?2, 9, 1, 1, 5, 5),
       (91, 'person', ?1, 1, NULL, NULL, NULL, NULL)`,
    [idOf.get('Liisa')!, idOf.get('Matti')!]
  );
  function liisa() {
    return t.persons().find((p) => p.given === 'Liisa');
  }
  expect(liisa()).toMatchObject({ photo_path: 'alone.jpg', crop: null });
  db.run('DELETE FROM media WHERE id = 91');
  expect(liisa()).toMatchObject({ photo_path: null, crop: null });
  // Her own Tag on the funeral makes it her portrait again.
  db.run(
    `UPDATE media_links SET scope_id = ? WHERE media_id = 90 AND crop_top = 1`,
    [idOf.get('Liisa')!]
  );
  expect(liisa()).toMatchObject({ photo_path: 'funeral.jpg' });
});

test('lists each family with its children in GEDCOM order', () => {
  const t = tree();
  const idOf = new Map(t.persons().map((p) => [p.given, p.id]));
  expect(t.families()).toEqual<unknown>([
    {
      id: anyNumber,
      husband_id: idOf.get('Matti')!,
      wife_id: idOf.get('Anna')!,
      child_ids: [idOf.get('Juho')!, idOf.get('Liisa')!]
    }
  ]);
});
