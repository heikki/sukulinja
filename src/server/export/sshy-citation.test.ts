// Tests a Citation of an Image at SSHY through a GEDZIP (ADR-0051). Its PAGE
// names the site and gives the address of the Image there.

import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { importGedcomFixture } from '@test/gedcom-fixture';
import { gedcom7Errors } from '@test/gedcom7/validate';
import { treeSnapshot } from '@test/tree-snapshot';
import { unzipSync } from 'fflate';

import { openAppCitations } from '@/server/citations/testing';
import { DatasetRegistry } from '@/server/datasets/registry';

import { packDataset } from './dataset';

let tmp = '';
let registry = new DatasetRegistry('');
beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'sshy-citation-'));
  registry = new DatasetRegistry(join(tmp, 'data'));
});
afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

test('carries a Citation of an Image at SSHY, and names the site', async () => {
  await importGedcomFixture(registry, 'a');
  const db = registry.open('a');
  const volume = 'I Ab:7 Lastenkirjat (1890-1899)';
  openAppCitations(db).create({
    personId: 2,
    volumeId: '1234',
    volume,
    archive: 'Keksityn seurakunnan arkisto',
    image: 201,
    fileId: 'sshy-100-24',
    box: { left: 10, top: 20, width: 300, height: 40 },
    text: null
  });
  db.run('UPDATE entries SET book_page = 48');

  const gdz = await packDataset(db, registry.mediaDir('a'));
  await registry.import({
    slug: 'b',
    source: { gedzip: gdz },
    sourceFilename: 'a.gdz'
  });
  const text = new TextDecoder().decode(unzipSync(gdz)['gedcom.ged']);
  expect(treeSnapshot(registry.open('b'))).toEqual(treeSnapshot(db));
  expect(gedcom7Errors(text)).toEqual([]);
  const page =
    'https://www.sukuhistoria.fi/sshy/sivut/jasenille/paikat.php?bid=100&pnum=24';
  expect(text).toContain(
    `2 PAGE Keksityn seurakunnan arkisto, ${volume}, s. 48. SSHY, kuva 24. ${page}\r\n`
  );
  expect(text).toContain(`1 FILE ${page}#astia-1234\r\n2 FORM text/html\r\n`);
});

test('carries a Citation of a book that Astia does not list', async () => {
  await importGedcomFixture(registry, 'a');
  const db = registry.open('a');
  const volume = 'I Aa:38 Rippikirja (1910-1919)';
  openAppCitations(db).create({
    personId: 2,
    volumeId: 'sshy-200',
    volume,
    archive: 'Keksityn seurakunnan arkisto',
    image: 2,
    fileId: 'sshy-200-2',
    box: { left: 10, top: 20, width: 300, height: 40 },
    text: null
  });
  const gdz = await packDataset(db, registry.mediaDir('a'));
  await registry.import({
    slug: 'b',
    source: { gedzip: gdz },
    sourceFilename: 'a.gdz'
  });
  const text = new TextDecoder().decode(unzipSync(gdz)['gedcom.ged']);
  expect(treeSnapshot(registry.open('b'))).toEqual(treeSnapshot(db));
  expect(gedcom7Errors(text)).toEqual([]);
  expect(text).toContain('1 PUBL Suomen Sukuhistoriallinen Yhdistys, SSHY');
  expect(text).not.toContain('Kansallisarkisto');
  expect(text).toContain(
    `2 PAGE Keksityn seurakunnan arkisto, ${volume}. SSHY, kuva 2. https`
  );
});
