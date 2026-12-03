// Tests the Event of an Entry (ADR-0033). A person chooses it in the Entry
// pane, whatever the Book of the Volume. The Event gives the Roles. The choice
// is made one time (ADR-0037).

import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  at,
  baptism,
  BAPTISMS,
  entriesDataset,
  made
} from '@/server/citations/test-entries';
import { NO_FIELDS } from '@/shared/entries/events';
import { LOCKED } from '@/shared/entries/lock';

let dir = '';
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'entry-events-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function dataset() {
  return entriesDataset(dir);
}

test('an Entry records the Event chosen in its Entry pane, whatever its Volume', async () => {
  const { db, entries, changes } = dataset();
  // A burial in the Volume of baptisms, because books mix their Registers.
  const rows = made(
    await entries.make(
      { ...at(3), event: 'BURI', fields: NO_FIELDS, ticked: [] },
      null,
      [{ personId: 3, role: null }]
    )
  );
  const entryId = rows[0]!.citation.entryId!;
  expect(rows[0]!.citation.event).toBe('BURI');
  expect(
    await entries.make(
      { ...at(4), event: null, fields: NO_FIELDS, ticked: [] },
      null,
      [{ personId: 4, role: null }]
    )
  ).toEqual({ rejected: 'Choose what kind of entry it is.' });
  // The Roles come from the Event. A burial names one person, with no Role.
  expect(
    await entries.make(
      { ...at(4), event: 'BURI', fields: NO_FIELDS, ticked: [] },
      null,
      [{ personId: 4, role: 'CHIL' }]
    )
  ).toEqual({ rejected: "That isn't a Role in this kind of entry." });
  expect(
    await entries.edit(entryId, {
      people: [
        { personId: 3, role: null },
        { personId: 4, role: null }
      ]
    })
  ).toEqual({ rejected: 'This kind of entry names one person.' });

  // The kind stays as saved (ADR-0037). Another kind makes a new Entry.
  const anew = {
    event: 'CHR' as const,
    people: [{ personId: 3, role: 'CHIL' }]
  };
  expect(await entries.edit(entryId, anew)).toEqual({ rejected: LOCKED });

  // An Entry with no Event gets one on Edit, one time, with a Change on each of
  // its Citations. Then the Event stays.
  db.run('UPDATE entries SET event = NULL WHERE id = ?', [entryId]);
  changes.length = 0;
  const edited = made(await entries.edit(entryId, anew));
  expect(edited.map((r) => r.citation.event)).toEqual(['CHR']);
  expect(changes.map((c) => c.what)).toEqual([
    { kind: 'event', volume: BAPTISMS, image: 3, from: null, to: 'CHR' },
    {
      kind: 'role',
      volume: BAPTISMS,
      image: 3,
      from: null,
      to: 'CHIL'
    }
  ]);
  expect(
    db.query('SELECT event FROM entries WHERE id = ?').get(entryId)
  ).toEqual({ event: 'CHR' });
  expect(
    await entries.edit(entryId, {
      event: 'BURI',
      people: [{ personId: 3, role: null }]
    })
  ).toEqual({ rejected: LOCKED });
});

test("an Entry made before its Event was chosen keeps what it says until it's chosen", async () => {
  const { db, entries } = dataset();
  const rows = made(
    await entries.make(baptism(3), 'Kaste', [{ personId: 1, role: 'CHIL' }])
  );
  const entryId = rows[0]!.citation.entryId!;
  db.run('UPDATE entries SET event = NULL WHERE id = ?', [entryId]);
  // The text is typed again with no change. The check of the names occurs only
  // when the names change.
  made(await entries.edit(entryId, { text: 'Kaste 1795' }));
  expect(
    await entries.edit(entryId, { people: [{ personId: 1, role: 'CHIL' }] })
  ).toEqual({ rejected: 'Choose what kind of entry it is.' });
});
