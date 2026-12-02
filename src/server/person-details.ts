// The data of the person panel for one person: their Facts, the Facts of their
// marriages, their Citations and their Photos.

import type { Database } from 'bun:sqlite';

import type { CitationRow, FactRow, PersonDetails } from '@/common/types';

import { createPhotos } from './photos';

// The source of the Citations of the person.
interface CitationsOf {
  ofPerson: (personId: number) => CitationRow[];
}

function yearOf(date: string | null) {
  const m = date === null ? null : /\d{4}/.exec(date);
  return m === null ? Infinity : Number(m[0]);
}

// Birth starts a life, and christening or baptism comes after it. Death ends a
// life, and burial comes after it. The other Facts are between them by date,
// whatever their dates are. For example, the residence of a household can start
// before the birth.
const LIFE_ORDER: Record<string, number> = {
  BIRT: 0,
  CHR: 1,
  BAPM: 1,
  DEAT: 3,
  BURI: 4,
  CREM: 4
};

function byLife(a: FactRow, b: FactRow) {
  const order = (LIFE_ORDER[a.tag] ?? 2) - (LIFE_ORDER[b.tag] ?? 2);
  return order === 0 ? yearOf(a.date) - yearOf(b.date) : order;
}

export function createPersonDetails(db: Database, citations: CitationsOf) {
  const photos = createPhotos(db);
  const person = db.prepare<{ id: number; sex: string | null }, [number]>(
    'SELECT id, sex FROM persons WHERE id = ?'
  );
  const name = db.prepare<
    { given: string | null; surname: string | null },
    [number]
  >(
    'SELECT given, surname FROM names WHERE person_id = ? ORDER BY sort_order LIMIT 1'
  );
  const personFacts = db.prepare<
    Omit<FactRow, 'familyId' | 'spouse'>,
    [number]
  >(
    `SELECT id, tag, type, date_text AS date, place, address, value FROM facts
     WHERE scope_type = 'person' AND scope_id = ? ORDER BY sort_order`
  );
  const marriageFacts = db.prepare<
    Omit<FactRow, 'spouse'> & {
      spouseGiven: string | null;
      spouseSurname: string | null;
    },
    [number]
  >(
    `SELECT f.id, fam.id AS familyId, f.tag, f.type, f.date_text AS date,
       f.place, f.address, f.value,
       n.given AS spouseGiven, n.surname AS spouseSurname
     FROM families fam
     JOIN facts f ON f.scope_type = 'family' AND f.scope_id = fam.id
     LEFT JOIN names n ON n.sort_order = 0 AND n.person_id =
       CASE WHEN fam.husband_id = ?1 THEN fam.wife_id ELSE fam.husband_id END
     WHERE fam.husband_id = ?1 OR fam.wife_id = ?1
     ORDER BY fam.id, f.sort_order`
  );

  const marriages = db.prepare<
    { familyId: number; given: string | null; surname: string | null },
    [number]
  >(
    `SELECT fam.id AS familyId, n.given, n.surname FROM families fam
     LEFT JOIN names n ON n.sort_order = 0 AND n.person_id =
       CASE WHEN fam.husband_id = ?1 THEN fam.wife_id ELSE fam.husband_id END
     WHERE fam.husband_id = ?1 OR fam.wife_id = ?1
     ORDER BY fam.id`
  );

  function fullName(given: string | null, surname: string | null) {
    const parts = [given, surname].filter((x) => x !== null && x !== '');
    return parts.length === 0 ? null : parts.join(' ');
  }

  // The Facts go from birth to death, with the Facts between them in date
  // order. Facts with no date keep their recorded order after the dated Facts.
  return (id: number): PersonDetails | null => {
    const p = person.get(id);
    if (p === null) return null;
    const n = name.get(id);
    const facts: FactRow[] = [
      ...personFacts
        .all(id)
        .map((f) => ({ ...f, familyId: null, spouse: null })),
      ...marriageFacts.all(id).map(({ spouseGiven, spouseSurname, ...f }) => ({
        ...f,
        spouse: fullName(spouseGiven, spouseSurname)
      }))
    ].sort(byLife);
    return {
      id: p.id,
      name: n === null ? null : fullName(n.given, n.surname),
      sex: p.sex,
      facts,
      marriages: marriages.all(id).map((m) => ({
        familyId: m.familyId,
        spouse: fullName(m.given, m.surname)
      })),
      citations: citations.ofPerson(id),
      photos: photos.ofPerson(id)
    };
  };
}
