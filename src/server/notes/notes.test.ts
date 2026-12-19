import { beforeEach, expect, test } from 'bun:test';

import type { NewChange } from '@/server/changes/changes';
import { openDb } from '@/server/common/database/db';
import { parseGedcom } from '@/server/gedcom/parser';
import { importGedcom } from '@/server/import/gedcom';

import { createNotes } from './notes';

// A matcher for any number, such as a new id.
const anyNumber: unknown = expect.any(Number);

// Made-up people: Matti (1) is married to Liisa (2). Juho (3) is not in their
// family. Matti and Juho point to the same shared note.
const GEDCOM = [
  '0 HEAD',
  '1 GEDC',
  '2 VERS 7.0',
  '0 @N1@ SNOTE Kylän historia',
  '0 @I1@ INDI',
  '1 NAME Matti /Esimerkki/',
  '1 NOTE <p><strong>Lehdessä 1913</strong></p>',
  '1 SNOTE @N1@',
  '1 BIRT',
  '2 DATE 1757',
  '2 NOTE Born at home',
  '2 NOTE',
  '3 CONT second line',
  '0 @I2@ INDI',
  '1 NAME Liisa /Malli/',
  '0 @I3@ INDI',
  '1 NAME Juho /Muu/',
  '1 SNOTE @N1@',
  '1 DEAT',
  '2 NOTE Juho died',
  '0 @F1@ FAM',
  '1 HUSB @I1@',
  '1 WIFE @I2@',
  '1 MARR',
  '2 DATE 1780',
  '2 NOTE Wedding at the manor',
  '0 TRLR',
  ''
].join('\n');

let db = openDb(':memory:');
let changes: NewChange[] = [];
let notes = createNotes(db, () => undefined);

beforeEach(() => {
  db = openDb(':memory:');
  importGedcom(db, parseGedcom(GEDCOM), () => null);
  db.run('UPDATE persons SET change_date = NULL');
  db.run('UPDATE families SET change_date = NULL');
  db.run('UPDATE shared_notes SET change_date = NULL');
  changes = [];
  notes = createNotes(db, (c) => {
    changes.push(c);
  });
});

function idOf(tag: string) {
  return db
    .query<{ id: number }, [string]>('SELECT id FROM facts WHERE tag = ?')
    .get(tag)!.id;
}

function changeOf(table: string, id: number) {
  return db
    .query<{ change_date: string | null }, [number]>(
      `SELECT change_date FROM ${table} WHERE id = ?`
    )
    .get(id)?.change_date;
}

function texts(personId: number) {
  return notes.ofPerson(personId).map((n) => n.text);
}

test('the notes of a person come first, then the notes of their Facts', () => {
  const birth = idOf('BIRT');
  const marriage = idOf('MARR');
  expect(notes.ofPerson(1)).toMatchObject([
    {
      factId: null,
      text: '<p><strong>Lehdessä 1913</strong></p>',
      shared: false
    },
    { factId: null, text: 'Kylän historia', shared: true },
    { factId: birth, text: 'Born at home' },
    { factId: birth, text: '\nsecond line' },
    { factId: marriage, text: 'Wedding at the manor' }
  ]);
  expect(texts(2)).toEqual(['Wedding at the manor']);
});

test('adds a note to the person, and to a Fact of their marriage', () => {
  const marriage = idOf('MARR');
  expect(notes.add(2, null, '  Liisan oma  ')).toEqual<unknown>({
    id: anyNumber
  });
  notes.add(2, marriage, 'Toinen');
  expect(texts(2)).toEqual(['Liisan oma', 'Wedding at the manor', 'Toinen']);
  expect(texts(1)).toContain('Toinen');
  expect(changeOf('persons', 2)).not.toBeNull();
  expect(changeOf('families', 1)).not.toBeNull();
  expect(changes.map((c) => c.what)).toEqual([
    { kind: 'note', did: 'add', tag: null, was: null, now: 'Liisan oma' },
    { kind: 'note', did: 'add', tag: 'MARR', was: null, now: 'Toinen' }
  ]);
});

test('refuses an empty note, and a Fact of another person', () => {
  expect(notes.add(1, null, ' \n ')).toEqual({
    rejected: 'A note needs some text.'
  });
  expect(notes.add(1, idOf('DEAT'), 'x')).toBeNull();
  expect(notes.add(99, null, 'x')).toBeNull();
  expect(changes).toEqual([]);
});

test('edits a note, and the Change gives its plain words', () => {
  const [own] = notes.ofPerson(1);
  expect(notes.edit(1, own!.id, 'Lehdessä 1914')).toEqual({ id: own!.id });
  expect(texts(1)[0]).toBe('Lehdessä 1914');
  expect(changes.map((c) => c.what)).toEqual([
    {
      kind: 'note',
      did: 'edit',
      tag: null,
      was: 'Lehdessä 1913',
      now: 'Lehdessä 1914'
    }
  ]);
  expect(notes.edit(1, own!.id, 'Lehdessä 1914')).toEqual({ id: own!.id });
  expect(changes).toHaveLength(1);
});

test('an edit of a shared note changes it for each record', () => {
  const shared = notes.ofPerson(1).find((n) => n.shared)!;
  notes.edit(1, shared.id, 'Kylän uusi historia');
  expect(texts(3)).toContain('Kylän uusi historia');
});

test('only the person or a spouse can change a note', () => {
  const juhos = notes.ofPerson(3).find((n) => n.text === 'Juho died')!;
  expect(notes.edit(1, juhos.id, 'x')).toBeNull();
  expect(notes.remove(1, juhos.id)).toBe(false);
  expect(texts(3)).toContain('Juho died');
});

test('deletes a note, and a shared note stays for the others', () => {
  const shared = notes.ofPerson(1).find((n) => n.shared)!;
  expect(notes.remove(1, shared.id)).toBe(true);
  expect(texts(1)).not.toContain('Kylän historia');
  expect(texts(3)).toContain('Kylän historia');
  const birthNote = notes.ofPerson(1).find((n) => n.text === 'Born at home')!;
  notes.remove(1, birthNote.id);
  expect(changes.map((c) => c.what)).toEqual([
    {
      kind: 'note',
      did: 'delete',
      tag: null,
      was: 'Kylän historia',
      now: null
    },
    { kind: 'note', did: 'delete', tag: 'BIRT', was: 'Born at home', now: null }
  ]);
});

test('an edit of a shared note sets the change date of the shared note', () => {
  const shared = notes.ofPerson(1).find((n) => n.shared)!;
  notes.edit(1, shared.id, 'Kylän uusi historia');
  expect(changeOf('shared_notes', 1)).not.toBeNull();
});

test('the shared note goes when no record points to it', () => {
  function count() {
    return db
      .query<{ n: number }, []>('SELECT COUNT(*) AS n FROM shared_notes')
      .get()!.n;
  }
  notes.remove(1, notes.ofPerson(1).find((n) => n.shared)!.id);
  expect(count()).toBe(1);
  notes.remove(3, notes.ofPerson(3).find((n) => n.shared)!.id);
  expect(count()).toBe(0);
});

test('a save of the same words keeps the HTML of a note', () => {
  const [own] = notes.ofPerson(1);
  notes.edit(1, own!.id, 'Lehdessä 1913\n');
  expect(texts(1)[0]).toBe('<p><strong>Lehdessä 1913</strong></p>');
  expect(changes).toEqual([]);
});
