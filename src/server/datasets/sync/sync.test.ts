import { describe, expect, test } from 'bun:test';

import { SYNC_PARTS } from '@/shared/operations/sync';

import { syncPreview } from './sync';
import {
  BASE,
  base,
  births,
  changes,
  make,
  open,
  person,
  q,
  run,
  source,
  useTrees
} from './testing';

useTrees();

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
    changes.length = 0;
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
    const preview = syncPreview(open('tama'), source(), {
      from: 'Toinen',
      parts: SYNC_PARTS
    });
    expect(preview.facts).toEqual({ added: 0, changed: 1, removed: 0 });
    expect(births()).toContainEqual({ given: 'Matti', date: '1750' });
  });
});
