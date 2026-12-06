// Makes a person or family record in the app. It gets a new xref after all
// import xrefs, a UID (ADR-0013), and a CHAN of now. The UID is new, or the UID
// of the same record in another dataset.

import type { Database } from 'bun:sqlite';

import { touchRecord } from '@/server/common/database/records';
import type { Sex } from '@/shared/types';

import { gedcomName } from './names';

type Table = 'persons' | 'families';

const LETTER: Record<Table, string> = { persons: 'I', families: 'F' };

// `@I<n>@` or `@F<n>@`, where n is one more than the largest n in the table. So
// it cannot be an xref from an import.
function nextXref(db: Database, table: Table) {
  const letter = LETTER[table];
  const row = db
    .query<{ last: number | null }, [string]>(
      `SELECT MAX(CAST(substr(xref, 3, length(xref) - 3) AS INTEGER)) AS last
       FROM ${table} WHERE xref GLOB ?`
    )
    .get(`@${letter}[0-9]*@`);
  return `@${letter}${(row?.last ?? 0) + 1}@`;
}

export function createRecords(db: Database) {
  const insertPerson = db.prepare<{ id: number }, [string, string, Sex]>(
    'INSERT INTO persons (xref, uid, sex) VALUES (?, ?, ?) RETURNING id'
  );
  const insertName = db.prepare<
    null,
    [number, string, string | null, string | null]
  >(
    `INSERT INTO names (person_id, full_text, given, surname, sort_order)
     VALUES (?, ?, ?, ?, 0)`
  );
  const insertFamily = db.prepare<
    { id: number },
    [string, string, number | null, number | null]
  >(
    `INSERT INTO families (xref, uid, husband_id, wife_id)
     VALUES (?, ?, ?, ?) RETURNING id`
  );

  return {
    // An empty string means none.
    person(
      name: { given: string; surname: string },
      sex: Sex,
      uid: string = crypto.randomUUID()
    ) {
      const { id } = insertPerson.get(nextXref(db, 'persons'), uid, sex)!;
      insertName.run(
        id,
        gedcomName(name.given, name.surname),
        name.given === '' ? null : name.given,
        name.surname === '' ? null : name.surname
      );
      touchRecord(db, { table: 'persons', id });
      return id;
    },

    // One or both of them can be null.
    family(
      husbandId: number | null,
      wifeId: number | null,
      uid: string = crypto.randomUUID()
    ) {
      const { id } = insertFamily.get(
        nextXref(db, 'families'),
        uid,
        husbandId,
        wifeId
      )!;
      touchRecord(db, { table: 'families', id });
      return id;
    }
  };
}
