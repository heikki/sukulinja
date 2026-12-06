import { afterEach, beforeEach } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { NewChange } from '@/server/changes/changes';
import { DatasetRegistry } from '@/server/datasets/registry';
import { SYNC_PARTS } from '@/shared/operations/sync';
import type { SyncPart } from '@/shared/operations/sync';

import { readCitations } from './citations';
import { readNotes } from './notes';
import { readPhotos, readTree } from './read';
import { sync } from './sync';

// The trees and helpers of the sync tests. Made-up people. Matti (A) and Liisa (B) have Juho (C). Juho married Anna (D),
// and they had Kalle (E).
export function gedcom(lines: string[]) {
  return ['0 HEAD', '1 GEDC', '2 VERS 7.0', ...lines, '0 TRLR', ''].join('\n');
}

export function person(
  xref: string,
  uid: string,
  name: string,
  more: string[] = []
) {
  return [`0 @${xref}@ INDI`, `1 NAME ${name}`, `1 UID ${uid}`, ...more];
}

// `kalle` names the family where Kalle is a child, F2 by default.
export function base(
  more: { f1?: string[]; f2?: string[]; kalle?: 'F1' | 'F2' | null } = {}
) {
  const kalle = more.kalle === undefined ? 'F2' : more.kalle;
  function childIn(f: string) {
    return kalle === f ? ['1 CHIL @I5@'] : [];
  }
  return [
    ...person('I1', 'A', 'Matti /Esimerkki/', [
      '1 SEX M',
      '1 BIRT',
      '2 DATE 1750',
      '1 FAMS @F1@'
    ]),
    ...person('I2', 'B', 'Liisa /Malli/', ['1 SEX F', '1 FAMS @F1@']),
    ...person('I3', 'C', 'Juho /Esimerkki/', [
      '1 SEX M',
      '1 BIRT',
      '2 DATE 1780',
      '1 FAMC @F1@',
      '1 FAMS @F2@'
    ]),
    ...person('I4', 'D', 'Anna /Muu/', ['1 SEX F', '1 FAMS @F2@']),
    ...person('I5', 'E', 'Kalle /Esimerkki/', [
      '1 SEX M',
      ...(kalle === null ? [] : [`1 FAMC @${kalle}@`])
    ]),
    '0 @F1@ FAM',
    '1 UID F1',
    '1 HUSB @I1@',
    '1 WIFE @I2@',
    '1 CHIL @I3@',
    ...childIn('F1'),
    ...(more.f1 ?? []),
    '0 @F2@ FAM',
    '1 UID F2',
    '1 HUSB @I3@',
    '1 WIFE @I4@',
    ...childIn('F2'),
    ...(more.f2 ?? [])
  ];
}

export const BASE = base();

let root = '';
let registry = new DatasetRegistry('/');
// The Changes of the last syncs. A test can empty it.
export const changes: NewChange[] = [];

export async function make(slug: string, lines: string[]) {
  await registry.import({
    slug,
    displayName: slug,
    source: { gedcom: gedcom(lines) },
    sourceFilename: `${slug}.ged`
  });
}

export function source() {
  const db = registry.open('toinen');
  return {
    tree: readTree(db),
    notes: readNotes(db),
    citations: readCitations(db),
    photos: readPhotos(db)
  };
}

export function run(parts: readonly SyncPart[] = SYNC_PARTS) {
  return sync(
    registry.open('tama'),
    source(),
    { from: 'Toinen', parts },
    (c) => {
      changes.push(c);
    }
  );
}

export function q<T>(sql: string) {
  return registry.open('tama').query<T, []>(sql).all();
}

export function births() {
  return q<{ given: string; date: string | null }>(
    `SELECT n.given, f.date_text AS date FROM persons p
     JOIN names n ON n.person_id = p.id
     LEFT JOIN facts f ON f.scope_type = 'person' AND f.scope_id = p.id AND f.tag = 'BIRT'
     ORDER BY n.given`
  );
}

// Gives each test of the file a new folder of datasets.
export function useTrees() {
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'dataset-sync-'));
    registry = new DatasetRegistry(root);
    changes.length = 0;
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });
}

export function open(slug: string) {
  return registry.open(slug);
}

export function rootDir() {
  return root;
}
