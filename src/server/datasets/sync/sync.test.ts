import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { NewChange } from '@/server/changes/changes';
import { DatasetRegistry } from '@/server/datasets/registry';
import { SYNC_PARTS } from '@/shared/operations/sync';
import type { SyncPart } from '@/shared/operations/sync';

import { copyPhotoFiles } from './photos';
import { readPhotos, readTree } from './read';
import { sync, syncPreview } from './sync';

// Made-up people. Matti (A) and Liisa (B) have Juho (C). Juho married Anna (D),
// and they had Kalle (E).
function gedcom(lines: string[]) {
  return ['0 HEAD', '1 GEDC', '2 VERS 7.0', ...lines, '0 TRLR', ''].join('\n');
}

function person(xref: string, uid: string, name: string, more: string[] = []) {
  return [`0 @${xref}@ INDI`, `1 NAME ${name}`, `1 UID ${uid}`, ...more];
}

// `kalle` names the family where Kalle is a child, F2 by default.
function base(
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

const BASE = base();

let root = '';
let registry = new DatasetRegistry('/');
let changes: NewChange[] = [];

async function make(slug: string, lines: string[]) {
  await registry.import({
    slug,
    displayName: slug,
    source: { gedcom: gedcom(lines) },
    sourceFilename: `${slug}.ged`
  });
}

function source() {
  const db = registry.open('toinen');
  return { tree: readTree(db), photos: readPhotos(db) };
}

function run(parts: readonly SyncPart[] = SYNC_PARTS) {
  return sync(
    registry.open('tama'),
    source(),
    { from: 'Toinen', parts },
    (c) => {
      changes.push(c);
    }
  );
}

function q<T>(sql: string) {
  return registry.open('tama').query<T, []>(sql).all();
}

function births() {
  return q<{ given: string; date: string | null }>(
    `SELECT n.given, f.date_text AS date FROM persons p
     JOIN names n ON n.person_id = p.id
     LEFT JOIN facts f ON f.scope_type = 'person' AND f.scope_id = p.id AND f.tag = 'BIRT'
     ORDER BY n.given`
  );
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'dataset-sync-'));
  registry = new DatasetRegistry(root);
  changes = [];
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('a sync from another dataset', () => {
  test('brings changed dates and names, and new people in their place', async () => {
    await make('tama', BASE);
    const there = BASE.map((l) =>
      l === '2 DATE 1750' ? '2 DATE 12 MAR 1750' : l
    ).map((l) =>
      l === '1 NAME Liisa /Malli/' ? '1 NAME Liisa Maria /Malli/' : l
    );
    await make('toinen', [
      ...there.map((l) =>
        l === '1 CHIL @I3@' ? '1 CHIL @I3@\n1 CHIL @I6@' : l
      ),
      ...person('I6', 'G', 'Pekka /Esimerkki/', [
        '1 SEX M',
        '1 BIRT',
        '2 DATE 1783',
        '1 FAMC @F1@'
      ])
    ]);
    const report = run();
    expect(report).toMatchObject({
      added: ['Pekka Esimerkki'],
      names: 1,
      facts: { added: 0, changed: 1, removed: 0 },
      paired: 0,
      skipped: []
    });
    expect(births()).toContainEqual({ given: 'Matti', date: '12 MAR 1750' });
    expect(births()).toContainEqual({ given: 'Pekka', date: '1783' });
    expect(
      q<{ given: string }>("SELECT given FROM names WHERE surname = 'Malli'")
    ).toEqual([{ given: 'Liisa Maria' }]);
    // Pekka is a child of Matti and Liisa, with the UID from there.
    expect(
      q<{ uid: string }>(
        `SELECT p.uid FROM family_children fc JOIN persons p ON p.id = fc.person_id
         JOIN families f ON f.id = fc.family_id WHERE f.uid = 'F1' ORDER BY fc.sort_order`
      )
    ).toEqual([{ uid: 'C' }, { uid: 'G' }]);
    expect(changes.map((c) => c.what.kind)).toEqual([
      'fact',
      'person',
      'person'
    ]);
    // The second sync finds nothing more.
    changes = [];
    expect(run()).toMatchObject({
      added: [],
      removed: [],
      names: 0,
      facts: { added: 0, changed: 0, removed: 0 },
      links: 0
    });
    expect(changes).toEqual([]);
  });

  test('pairs a person added by hand in both by name, birth year and family', async () => {
    function pekka(uid: string, date: string) {
      return person('I6', uid, 'Pekka /Esimerkki/', [
        '1 SEX M',
        '1 BIRT',
        `2 DATE ${date}`,
        '1 FAMC @F2@'
      ]);
    }
    function withPekka(uid: string, date: string) {
      return [...base({ f2: ['1 CHIL @I6@'] }), ...pekka(uid, date)];
    }
    await make('tama', withPekka('here-pekka', '1810'));
    await make('toinen', withPekka('there-pekka', '4 MAY 1811'));
    const report = run();
    expect(report).toMatchObject({
      added: [],
      paired: 1,
      facts: { changed: 1 }
    });
    expect(births()).toContainEqual({ given: 'Pekka', date: '4 MAY 1811' });
    expect(
      q<{ n: number }>(
        "SELECT COUNT(*) AS n FROM persons WHERE uid = 'there-pekka'"
      )
    ).toEqual([{ n: 1 }]);
  });

  test('pairs a person by a relative when their families differ', async () => {
    // Here Pekka is a child of Juho alone. There he is a child of Juho and
    // Anna, and his surname is in its long form.
    await make('tama', [
      ...base(),
      ...person('I6', 'here-pekka', 'Pekka /Esim/', ['1 BIRT', '2 DATE 1810']),
      '0 @F9@ FAM',
      '1 HUSB @I3@',
      '1 CHIL @I6@'
    ]);
    await make('toinen', [
      ...base({ f2: ['1 CHIL @I6@'] }),
      ...person('I6', 'there-pekka', 'Pekka /Esimerkki/', [
        '1 BIRT',
        '2 DATE 1811'
      ])
    ]);
    const report = run();
    expect(report).toMatchObject({ added: [], removed: [], paired: 1 });
    expect(births()).toContainEqual({ given: 'Pekka', date: '1811' });
  });

  test('pairs the double of a person that has their family', async () => {
    // Here Juho has two sons Pekka. The first has a wife Liisa, as the one
    // Pekka there has. The second has no family.
    const pekka = ['1 SEX M', '1 FAMC @F2@', '1 FAMS @F9@'];
    await make('tama', [
      ...base({ f2: ['1 CHIL @I6@', '1 CHIL @I7@'] }),
      ...person('I6', 'pekka-1', 'Pekka /Esimerkki/', pekka),
      ...person('I7', 'pekka-2', 'Pekka /Esimerkki/', ['1 FAMC @F2@']),
      ...person('I8', 'liisa-1', 'Liisa /Uusi/', ['1 FAMS @F9@']),
      '0 @F9@ FAM',
      '1 HUSB @I6@',
      '1 WIFE @I8@'
    ]);
    await make('toinen', [
      ...base({ f2: ['1 CHIL @I6@'] }),
      ...person('I6', 'pekka-x', 'Pekka /Esimerkki/', pekka),
      ...person('I8', 'liisa-x', 'Liisa /Uusi/', ['1 FAMS @F9@']),
      '0 @F9@ FAM',
      '1 HUSB @I6@',
      '1 WIFE @I8@'
    ]);
    const report = run();
    expect(report).toMatchObject({ added: [], removed: ['Pekka Esimerkki'] });
    expect(report.paired).toBe(2);
    expect(
      q<{ uid: string }>(
        "SELECT p.uid FROM families f JOIN persons p ON p.id = f.husband_id WHERE f.wife_id IS NOT NULL AND p.uid = 'pekka-x'"
      )
    ).toEqual([{ uid: 'pekka-x' }]);
  });

  test('takes out the Facts, people and places in families that there lacks', async () => {
    // Here Kalle has a sister Maija, and Matti has a death.
    await make('tama', [
      ...base({ f2: ['1 CHIL @I9@'] }).map((l) =>
        l === '2 DATE 1750' ? '2 DATE 1750\n1 DEAT\n2 DATE 1820' : l
      ),
      ...person('I9', 'Z', 'Maija /Esimerkki/', ['1 SEX F', '1 FAMC @F2@'])
    ]);
    // There Maija and the death are not.
    await make('toinen', base());
    const report = run();
    expect(report).toMatchObject({
      removed: ['Maija Esimerkki'],
      facts: { added: 0, changed: 0, removed: 1 }
    });
    expect(births().map((b) => b.given)).not.toContain('Maija');
    expect(
      q<{ n: number }>("SELECT COUNT(*) AS n FROM facts WHERE tag = 'DEAT'")
    ).toEqual([{ n: 0 }]);
  });

  test('moves a child to the parents that they have there', async () => {
    // There Kalle is a child of Matti and Liisa, not of Juho and Anna.
    await make('tama', BASE);
    await make('toinen', base({ kalle: 'F1' }));
    const report = run();
    expect(report.skipped).toEqual([]);
    expect(report.links).toBe(1);
    expect(
      q<{ uid: string }>(
        `SELECT f.uid FROM family_children fc JOIN persons p ON p.id = fc.person_id
         JOIN families f ON f.id = fc.family_id WHERE p.uid = 'E'`
      )
    ).toEqual([{ uid: 'F1' }]);
  });

  test('adds a Fact there that has no pair here, and a new marriage', async () => {
    await make('tama', BASE);
    await make('toinen', [
      ...base({ f2: ['1 MARR', '2 DATE 1805'] }).map((l) =>
        l === '1 FAMC @F2@' ? '1 FAMC @F2@\n1 RESI\n2 PLAC Juva' : l
      )
    ]);
    const report = run();
    expect(report.facts).toEqual({ added: 2, changed: 0, removed: 0 });
    expect(
      q<{ tag: string; scope_type: string }>(
        "SELECT tag, scope_type FROM facts WHERE tag IN ('RESI', 'MARR') ORDER BY tag"
      )
    ).toEqual([
      { tag: 'MARR', scope_type: 'family' },
      { tag: 'RESI', scope_type: 'person' }
    ]);
  });

  test('brings new parents and their family above a person', async () => {
    await make('tama', BASE);
    await make('toinen', [
      ...BASE.map((l) =>
        l === '1 NAME Anna /Muu/' ? '1 NAME Anna /Muu/\n1 FAMC @F3@' : l
      ),
      ...person('I7', 'H', 'Heikki /Muu/', ['1 SEX M', '1 FAMS @F3@']),
      ...person('I8', 'J', 'Kaisa /Muu/', ['1 SEX F', '1 FAMS @F3@']),
      '0 @F3@ FAM',
      '1 UID F3',
      '1 HUSB @I7@',
      '1 WIFE @I8@',
      '1 CHIL @I4@'
    ]);
    const report = run();
    expect(report.added.sort()).toEqual(['Heikki Muu', 'Kaisa Muu']);
    expect(report.families).toBe(1);
    expect(
      q<{ h: string; w: string; c: string }>(
        `SELECT h.uid AS h, w.uid AS w, c.uid AS c FROM families f
         JOIN persons h ON h.id = f.husband_id JOIN persons w ON w.id = f.wife_id
         JOIN family_children fc ON fc.family_id = f.id JOIN persons c ON c.id = fc.person_id
         WHERE f.uid = 'F3'`
      )
    ).toEqual([{ h: 'H', w: 'J', c: 'D' }]);
  });

  test('a preview tells the same and changes nothing', async () => {
    await make('tama', BASE);
    await make(
      'toinen',
      BASE.map((l) => (l === '2 DATE 1750' ? '2 DATE 1751' : l))
    );
    const preview = syncPreview(registry.open('tama'), source(), {
      from: 'Toinen',
      parts: SYNC_PARTS
    });
    expect(preview.facts).toEqual({ added: 0, changed: 1, removed: 0 });
    expect(births()).toContainEqual({ given: 'Matti', date: '1750' });
  });
});

// Puts a Photo with links of people (by UID) into a dataset. A link with a
// `top` has a Box, so it is a Tag.
function photo(
  slug: string,
  path: string,
  links: Array<{ uid: string; top?: number; order?: number }>
) {
  const db = registry.open(slug);
  const { id } = db
    .query<{ id: number }, [string]>(
      `INSERT INTO media (file_path, format, original_path)
       VALUES (?, 'image/jpeg', 'kesa.jpg') RETURNING id`
    )
    .get(path)!;
  for (const l of links) {
    db.run(
      `INSERT INTO media_links (media_id, scope_type, scope_id, crop_top,
         crop_left, crop_width, crop_height, sort_order)
       SELECT ?, 'person', id, ?, ?, ?, ?, ? FROM persons WHERE uid = ?`,
      [
        id,
        l.top ?? null,
        l.top === undefined ? null : 0,
        l.top === undefined ? null : 10,
        l.top === undefined ? null : 10,
        l.order ?? 0,
        l.uid
      ]
    );
  }
}

function tagsHere() {
  return q<{ path: string; uid: string; top: number | null; order: number }>(
    `SELECT m.file_path AS path, p.uid, l.crop_top AS top, l.sort_order AS "order"
     FROM media_links l JOIN media m ON m.id = l.media_id
     JOIN persons p ON p.id = l.scope_id
     ORDER BY m.file_path, p.uid, l.crop_top`
  );
}

describe('the Photos of a sync', () => {
  test('brings Photos and Tags, and removes the Photos and Tags that are not there', async () => {
    await make('tama', BASE);
    await make('toinen', BASE);
    photo('tama', 'vanha.jpg', [{ uid: 'A', top: 1 }]);
    photo('tama', 'yhteinen.jpg', [
      { uid: 'A', top: 1 },
      { uid: 'B', top: 2 }
    ]);
    photo('toinen', 'yhteinen.jpg', [
      { uid: 'A', top: 5, order: 1 },
      { uid: 'C' }
    ]);
    photo('toinen', 'uusi.jpg', [{ uid: 'E', top: 3 }]);
    const report = run();
    expect(report.photos).toEqual({ added: 1, removed: 1, links: 1 });
    expect(report.tags).toEqual({ added: 1, changed: 1, removed: 1 });
    expect(tagsHere()).toEqual([
      { path: 'uusi.jpg', uid: 'E', top: 3, order: 0 },
      { path: 'yhteinen.jpg', uid: 'A', top: 5, order: 1 },
      { path: 'yhteinen.jpg', uid: 'C', top: null, order: 0 }
    ]);
    expect(q<{ n: number }>('SELECT COUNT(*) AS n FROM media')).toEqual([
      { n: 2 }
    ]);
    const kinds = changes.map((c) => c.what.kind);
    expect(kinds.filter((k) => k === 'photo')).toHaveLength(2);
    expect(changes.filter((c) => c.what.kind === 'tag')).toMatchObject([
      { what: { moved: true } },
      { what: { moved: false } }
    ]);
    expect(kinds.filter((k) => k === 'untag')).toHaveLength(1);
    expect(
      syncPreview(registry.open('tama'), source(), {
        from: 'Toinen',
        parts: SYNC_PARTS
      })
    ).toMatchObject({
      photos: { added: 0, removed: 0, links: 0 },
      tags: { added: 0, changed: 0, removed: 0 }
    });
  });

  test('removes an extra link, and tells a new portrait', async () => {
    await make('tama', BASE);
    await make('toinen', BASE);
    photo('tama', 'kuva.jpg', [
      { uid: 'A', top: 1, order: 2 },
      { uid: 'A' },
      { uid: 'A' }
    ]);
    photo('toinen', 'kuva.jpg', [{ uid: 'A', top: 1 }, { uid: 'A' }]);
    expect(run(['photos'])).toMatchObject({
      photos: { added: 0, removed: 0, links: 1 },
      tags: { added: 0, changed: 1, removed: 0 }
    });
    expect(changes.map((c) => c.what)).toEqual([
      { kind: 'portrait', photo: 'kesa.jpg' }
    ]);
    expect(tagsHere()).toHaveLength(2);
  });

  test('brings only the chosen part', async () => {
    await make('tama', BASE);
    await make(
      'toinen',
      BASE.map((l) => (l === '2 DATE 1750' ? '2 DATE 1751' : l))
    );
    photo('toinen', 'uusi.jpg', [{ uid: 'A', top: 3 }]);
    expect(run(['photos'])).toMatchObject({
      facts: { added: 0, changed: 0, removed: 0 },
      photos: { added: 1, removed: 0 }
    });
    expect(births()).toContainEqual({ given: 'Matti', date: '1750' });
    photo('toinen', 'toinen.jpg', []);
    expect(run(['people'])).toMatchObject({
      facts: { added: 0, changed: 1, removed: 0 },
      photos: { added: 0, removed: 0 }
    });
  });

  test('keeps the links of a person with no twin', async () => {
    await make('tama', BASE);
    await make('toinen', BASE);
    photo('tama', 'yhteinen.jpg', [{ uid: 'A', top: 1 }]);
    photo('toinen', 'yhteinen.jpg', []);
    // Only the Photos come, so Matti stays here and keeps a twin. Remove his
    // UID there, so that he has no twin by UID.
    registry.open('tama').run("UPDATE persons SET uid = 'X' WHERE uid = 'A'");
    registry
      .open('tama')
      .run(
        "UPDATE names SET given = 'Toinen' WHERE person_id = (SELECT id FROM persons WHERE uid = 'X')"
      );
    photo('tama', 'vanha.jpg', [{ uid: 'X' }]);
    const report = run(['photos']);
    expect(report.tags).toEqual({ added: 0, changed: 0, removed: 0 });
    expect(report.skipped).toEqual(['kesa.jpg: on a person who is not there']);
    expect(tagsHere()).toHaveLength(2);
  });
});

test('copies only the missing files of the Photos', async () => {
  const from = join(root, 'from');
  const to = join(root, 'to');
  await Bun.write(join(from, 'uusi.jpg'), 'there');
  await Bun.write(join(from, 'yhteinen.jpg'), 'there');
  await Bun.write(join(to, 'yhteinen.jpg'), 'here');
  const photos = ['uusi.jpg', 'yhteinen.jpg', 'puuttuu.jpg'].map((path) => ({
    id: 1,
    file_path: path,
    format: 'image/jpeg',
    original_path: null,
    links: []
  }));
  const missing = await copyPhotoFiles(photos, from, to);
  expect(missing.map((p) => p.file_path)).toEqual(['puuttuu.jpg']);
  expect(await Bun.file(join(to, 'uusi.jpg')).text()).toBe('there');
  expect(await Bun.file(join(to, 'yhteinen.jpg')).text()).toBe('here');
  expect(await Bun.file(join(to, 'puuttuu.jpg')).exists()).toBe(false);
});
