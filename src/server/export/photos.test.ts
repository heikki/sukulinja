// Tests the Photos in an export: their Origin (ADR-0044), and their title and
// description (ADR-0045). An import of the export gives them back.

import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { importGedcomFixture } from '@test/gedcom-fixture';
import { gedcom7Errors } from '@test/gedcom7/validate';
import { unzipSync } from 'fflate';

import { DatasetRegistry } from '@/server/datasets/registry';
import {
  createPhotos,
  openOrigins,
  openTimeline,
  openTitles
} from '@/server/photos';

import { packDataset } from './dataset';

let tmp = '';
let registry = new DatasetRegistry('');
beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'export-photos-'));
  registry = new DatasetRegistry(join(tmp, 'data'));
});
afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

async function importFixture() {
  await importGedcomFixture(registry, 'a');
}

// Imports the export of dataset `a` as `b`. The result is the GEDCOM text.
async function roundTrip() {
  const gdz = await packDataset(registry.open('a'), registry.mediaDir('a'));
  await registry.import({
    slug: 'b',
    source: { gedzip: gdz },
    sourceFilename: 'a.gdz'
  });
  return new TextDecoder().decode(unzipSync(gdz)['gedcom.ged']);
}

test('carries the Origin of a Photo as a SOUR of its OBJE records', async () => {
  await importFixture();
  const db = registry.open('a');
  const photos = createPhotos(db);
  const origins = openOrigins(db, photos, () => undefined);
  const ids = photos.all().map((p) => p.id);
  origins.set(ids, 'Sedän kuvat');
  const text = await roundTrip();
  expect(text).toContain('1 TITL Sedän kuvat');
  expect(text).toMatch(/2 FORM image\/jpeg\r\n1 SOUR @ORIGIN_1@/u);
  expect(gedcom7Errors(text)).toEqual([]);
  const back = createPhotos(registry.open('b')).all();
  expect(back.map((p) => p.origin)).toEqual(ids.map(() => 'Sedän kuvat'));
});

test('carries the title and description of a Photo, also with no link', async () => {
  await importFixture();
  const db = registry.open('a');
  const photos = createPhotos(db);
  const titles = openTitles(db, photos, openTimeline(db), () => undefined);
  const texts = new Map(
    photos.all().map((p, n) => [
      p.path,
      {
        title: `Kuva ${n}`,
        description: `Kesä 19${n}0\nMummola`,
        date: null,
        place: null
      }
    ])
  );
  for (const p of photos.all()) titles.describe(p.id, texts.get(p.path)!);
  const text = await roundTrip();
  expect(text).toMatch(/2 FORM image\/jpeg\r\n2 TITL Kuva 0\r\n1 NOTE Kesä/u);
  expect(text).toContain('1 NOTE Kesä 1900\r\n2 CONT Mummola');
  expect(gedcom7Errors(text)).toEqual([]);
  const back = createPhotos(registry.open('b'))
    .all()
    .map((p) => ({ title: p.title, description: p.description }))
    .toSorted((a, b) => a.title!.localeCompare(b.title!));
  expect(back).toEqual(
    [...texts.values()]
      .map(({ title, description }) => ({ title, description }))
      .toSorted((a, b) => a.title.localeCompare(b.title))
  );
});

test('carries the date and place of a Photo as standard structures, and guesses the Timeline back', async () => {
  await importFixture();
  const db = registry.open('a');
  const photos = createPhotos(db);
  const timeline = openTimeline(db);
  const titles = openTitles(db, photos, timeline, () => undefined);
  const [first, second, ...rest] = photos.all();
  titles.describe(first!.id, {
    title: null,
    description: null,
    date: 'ABT 1937',
    place: 'Haukivuori'
  });
  titles.describe(second!.id, {
    title: null,
    description: null,
    date: '1920',
    place: null
  });
  // The undated Photos go last, in the reverse order.
  for (const p of rest) timeline.move(p.id, null);
  const order = photos.all().map((p) => p.path);
  const text = await roundTrip();
  expect(text).toContain(
    '1 SCHMA\r\n2 TAG _DATE https://gedcom.io/terms/v7/DATE\r\n2 TAG _PLAC https://gedcom.io/terms/v7/PLAC'
  );
  expect(text).toContain('1 _DATE ABT 1937\r\n1 _PLAC Haukivuori');
  expect(text).toContain('1 _DATE 1920');
  expect(gedcom7Errors(text)).toEqual([]);
  const back = createPhotos(registry.open('b')).all();
  expect(
    back.map((p) => ({ path: p.path, date: p.date, place: p.place }))
  ).toContainEqual({
    path: first!.path,
    date: 'ABT 1937',
    place: 'Haukivuori'
  });
  // The import guesses the place of a Photo with no date. The dated Photos
  // keep the order of their dates.
  const dated = back.filter((p) => p.date !== null).map((p) => p.path);
  expect(dated).toEqual(order.slice(0, 2));
});
