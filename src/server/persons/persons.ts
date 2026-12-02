// Changes the name and sex of a person. Only the first name changes. More names
// are a later feature. Each change is a Change on the person and sets their
// CHAN to now.

import type { Database } from 'bun:sqlite';

import type { PersonName } from '@/common/types';

import type { NewChange } from '../changes/changes';
import { touchRecord } from '../datasets/records';
import { gedcomName, plainName, refusedName } from './names';

export type PersonAnswer = { id: number } | { rejected: string } | null;

interface NameRecord {
  id: number;
  full_text: string;
  given: string | null;
  surname: string | null;
  suffix: string | null;
}

const SEX_WORDS: Record<string, string> = {
  M: 'male',
  F: 'female',
  X: 'other'
};

// A name and sex as a Change shows them: "Matti Virtanen, male".
function nameWords(fullText: string, sex: string | null) {
  const name = plainName(fullText);
  const word = sex === null ? undefined : SEX_WORDS[sex];
  return word === undefined ? name : `${name}, ${word}`;
}

// True when the name and sex did not change.
function unchanged(
  before: NameRecord | null,
  sex: string | null,
  name: PersonName
) {
  return (
    (before?.given ?? '') === name.given &&
    (before?.surname ?? '') === name.surname &&
    sex === name.sex
  );
}

export function createPersons(
  db: Database,
  changed: (change: NewChange) => void
) {
  const sexOf = db.prepare<{ sex: string | null }, [number]>(
    'SELECT sex FROM persons WHERE id = ?'
  );
  const firstName = db.prepare<NameRecord, [number]>(
    `SELECT id, full_text, given, surname, suffix FROM names
     WHERE person_id = ? ORDER BY sort_order, id LIMIT 1`
  );
  const setSex = db.prepare<null, [string, number]>(
    'UPDATE persons SET sex = ? WHERE id = ?'
  );
  const setName = db.prepare<
    null,
    [string, string | null, string | null, number]
  >('UPDATE names SET full_text = ?, given = ?, surname = ? WHERE id = ?');
  const insertName = db.prepare<
    null,
    [number, string, string | null, string | null]
  >(
    `INSERT INTO names (person_id, full_text, given, surname, sort_order)
     VALUES (?, ?, ?, ?, 0)`
  );
  // The given name and surname pieces from an import repeat the name, so they
  // follow it. The function adds no piece where there was none.
  const setPiece = db.prepare<null, [string, number, string]>(
    'UPDATE name_pieces SET value = ? WHERE name_id = ? AND tag = ?'
  );
  const dropPiece = db.prepare<null, [number, string]>(
    'DELETE FROM name_pieces WHERE name_id = ? AND tag = ?'
  );

  function piece(nameId: number, tag: string, value: string | null) {
    if (value === null) dropPiece.run(nameId, tag);
    else setPiece.run(value, nameId, tag);
  }

  // Writes the first name of the person and keeps its suffix. When the person
  // has no name, the function adds one.
  function writeName(personId: number, given: string, surname: string) {
    const name = firstName.get(personId);
    const g = given === '' ? null : given;
    const s = surname === '' ? null : surname;
    if (name === null) {
      insertName.run(personId, gedcomName(given, surname), g, s);
      return;
    }
    const suffix = name.suffix === null ? '' : ` ${name.suffix}`;
    setName.run(`${gedcomName(given, surname)}${suffix}`, g, s, name.id);
    piece(name.id, 'GIVN', g);
    piece(name.id, 'SURN', s);
  }

  return {
    // Changes the name and sex of the person. The result is null when the
    // person does not exist.
    edit(personId: number, name: PersonName): PersonAnswer {
      const person = sexOf.get(personId);
      if (person === null) return null;
      const refused = refusedName(name);
      if (refused !== null) return refused;
      const given = name.given.trim();
      const surname = name.surname.trim();
      const before = firstName.get(personId);
      const was = nameWords(before?.full_text ?? '', person.sex);
      const now = nameWords(gedcomName(given, surname), name.sex);
      if (unchanged(before, person.sex, { ...name, given, surname })) {
        return { id: personId };
      }
      db.transaction(() => {
        writeName(personId, given, surname);
        setSex.run(name.sex, personId);
        touchRecord(db, { table: 'persons', id: personId });
        changed({
          on: { personId },
          what: { kind: 'person', did: 'edit', was, now }
        });
      })();
      return { id: personId };
    }
  };
}

export type Persons = ReturnType<typeof createPersons>;
