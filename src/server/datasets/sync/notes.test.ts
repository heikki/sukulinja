import { expect, test } from 'bun:test';

import { BASE, changes, make, open, q, run, useTrees } from './testing';

useTrees();

// Puts a note on the person of the UID, or on their birth.
function note(slug: string, uid: string, text: string, onBirth = false) {
  const owner = onBirth
    ? `SELECT 'fact', f.id, ? FROM facts f JOIN persons p ON p.id = f.scope_id
       WHERE f.scope_type = 'person' AND f.tag = 'BIRT' AND p.uid = ?`
    : "SELECT 'person', id, ? FROM persons WHERE uid = ?";
  open(slug).run(`INSERT INTO notes (owner_type, owner_id, text) ${owner}`, [
    text,
    uid
  ]);
}

test('the notes of twins and their Facts become the same as there', async () => {
  await make('tama', BASE);
  await make('toinen', BASE);
  note('tama', 'A', 'sama');
  note('tama', 'A', 'vanha');
  note('tama', 'C', 'syntymä', true);
  note('toinen', 'A', 'sama');
  note('toinen', 'A', '<p>uusi</p>');
  note('toinen', 'C', 'syntymä', true);
  note('toinen', 'C', 'kaste', true);
  expect(run(['people']).notes).toEqual({ added: 2, removed: 1 });
  expect(
    q<{ owner: string; text: string }>(
      'SELECT owner_type AS owner, text FROM notes ORDER BY owner_type, text'
    )
  ).toEqual([
    { owner: 'fact', text: 'kaste' },
    { owner: 'fact', text: 'syntymä' },
    { owner: 'person', text: '<p>uusi</p>' },
    { owner: 'person', text: 'sama' }
  ]);
  expect(changes.map((c) => c.what)).toContainEqual({
    kind: 'note',
    did: 'add',
    tag: 'BIRT',
    was: null,
    now: 'kaste'
  });
  expect(changes.map((c) => c.what)).toContainEqual({
    kind: 'note',
    did: 'delete',
    tag: null,
    was: 'vanha',
    now: null
  });
  expect(run(['people']).notes).toEqual({ added: 0, removed: 0 });
});

test('a note comes in its place in the order there', async () => {
  await make('tama', BASE);
  await make('toinen', BASE);
  note('tama', 'A', 'toinen');
  note('toinen', 'A', 'ensin');
  note('toinen', 'A', 'toinen');
  run(['people']);
  expect(
    q<{ text: string }>('SELECT text FROM notes ORDER BY sort_order, id')
  ).toEqual([{ text: 'ensin' }, { text: 'toinen' }]);
});
