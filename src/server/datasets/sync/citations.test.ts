import { describe, expect, test } from 'bun:test';

import { syncPreview } from './sync';
import { BASE, changes, make, open, q, run, source, useTrees } from './testing';

useTrees();

// Matti (A) cites a source on his birth, and a Volume Entry.
function cited(sources: string[], matti: string[]) {
  return [
    ...BASE.flatMap((l) => (l === '2 DATE 1750' ? [l, ...matti] : [l])),
    ...sources
  ];
}

const KIRJA = ['0 @S1@ SOUR', '1 TITL Kastetut 1750'];
const MUU = ['0 @S2@ SOUR', '1 TITL Rippikirja'];

function citationsHere() {
  return q<{
    uid: string;
    title: string | null;
    page: string | null;
    fact: string | null;
  }>(
    `SELECT p.uid, s.title, c.page, f.tag AS fact FROM citations c
     JOIN persons p ON p.id = c.scope_id
     LEFT JOIN sources s ON s.id = c.source_id
     LEFT JOIN fact_citations fc ON fc.citation_id = c.id
     LEFT JOIN facts f ON f.id = fc.fact_id
     ORDER BY p.uid, c.page`
  );
}

describe('the sources and Citations of a sync', () => {
  test('brings new Citations and their support, and removes the old ones', async () => {
    await make(
      'tama',
      cited([...KIRJA, ...MUU], ['2 SOUR @S2@', '3 PAGE vanha'])
    );
    await make('toinen', cited(KIRJA, ['2 SOUR @S1@', '3 PAGE s. 12']));
    const report = run(['sources']);
    expect(report.citations).toEqual({
      added: 1,
      changed: 0,
      removed: 1,
      supports: 1,
      sources: 1,
      entries: 0
    });
    expect(citationsHere()).toEqual([
      { uid: 'A', title: 'Kastetut 1750', page: 's. 12', fact: 'BIRT' }
    ]);
    expect(q<{ title: string }>('SELECT title FROM sources')).toEqual([
      { title: 'Kastetut 1750' }
    ]);
    expect(changes.map((c) => c.what)).toEqual([
      { kind: 'citations', from: 'Toinen', added: 1, changed: 0, removed: 1 },
      { kind: 'support', did: 'add', tag: 'BIRT', fact: '1750' }
    ]);
    const again = syncPreview(open('tama'), source(), {
      from: 'Toinen',
      parts: ['sources']
    });
    expect(again.citations).toEqual({
      added: 0,
      changed: 0,
      removed: 0,
      supports: 0,
      sources: 0,
      entries: 0
    });
  });

  test('brings an Entry with its Citation', async () => {
    await make('tama', BASE);
    await make('toinen', cited(KIRJA, []));
    const db = open('toinen');
    const entry = db
      .query<{ id: number }, []>(
        `INSERT INTO entries (source_id, page, event, volume_id, volume, image,
           file_id, box_left, box_top, box_width, box_height)
         VALUES (1, 's. 3', 'CHR', 'v1', 'Kastetut', 3, 'f3', 1, 2, 30, 40)
         RETURNING id`
      )
      .get()!;
    db.run(
      `INSERT INTO citations (scope_type, scope_id, entry_id, role)
       SELECT 'person', id, ?, 'CHIL' FROM persons WHERE uid = 'A'`,
      [entry.id]
    );
    expect(run(['sources']).citations).toMatchObject({
      added: 1,
      sources: 1,
      entries: 1
    });
    expect(
      q<{ uid: string; role: string; volume: string; title: string }>(
        `SELECT p.uid, c.role, e.volume, s.title FROM citations c
         JOIN persons p ON p.id = c.scope_id
         JOIN entries e ON e.id = c.entry_id JOIN sources s ON s.id = e.source_id`
      )
    ).toEqual([
      { uid: 'A', role: 'CHIL', volume: 'Kastetut', title: 'Kastetut 1750' }
    ]);
  });

  test('changes the words of a Citation, and keeps its notes', async () => {
    await make(
      'tama',
      cited(KIRJA, ['2 SOUR @S1@', '3 PAGE s. 12', '3 QUAY 1'])
    );
    await make(
      'toinen',
      cited(KIRJA, ['2 SOUR @S1@', '3 PAGE s. 12', '3 QUAY 3'])
    );
    open('tama').run(
      "INSERT INTO notes (owner_type, owner_id, text) SELECT 'citation', id, 'oma' FROM citations"
    );
    expect(run(['sources']).citations).toMatchObject({
      added: 0,
      changed: 1,
      removed: 0,
      supports: 0
    });
    expect(q<{ quality: number }>('SELECT quality FROM citations')).toEqual([
      { quality: 3 }
    ]);
    expect(
      q<{ n: number }>(
        "SELECT COUNT(*) AS n FROM notes WHERE owner_type = 'citation'"
      )
    ).toEqual([{ n: 1 }]);
  });

  test('pairs two sources of one title in their order', async () => {
    const two = [
      '0 @S1@ SOUR',
      '1 TITL Sama',
      '0 @S2@ SOUR',
      '1 TITL Sama',
      '1 AUTH Toinen'
    ];
    await make('tama', cited(two, ['2 SOUR @S1@', '3 PAGE a']));
    await make('toinen', cited(two, ['2 SOUR @S2@', '3 PAGE a']));
    run(['sources']);
    const again = syncPreview(open('tama'), source(), {
      from: 'Toinen',
      parts: ['sources']
    });
    expect(again.citations.sources).toBe(0);
    expect(
      q<{ author: string | null }>(
        'SELECT s.author FROM citations c JOIN sources s ON s.id = c.source_id'
      )
    ).toEqual([{ author: 'Toinen' }]);
  });
});
