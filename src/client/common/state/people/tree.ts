// The people and the families of a dataset (the Tree). The chart, the search,
// the lists and the viewers read them here. The chart owns only Root and the
// selection.

import { signal } from '@lit-labs/signals';

import { ApiError } from '@/client/common/data/dataset-api';
import type { DatasetApi } from '@/client/common/data/dataset-api';
import type { Readable } from '@/client/common/state/store';
import type { FamilyRow, PersonRow } from '@/shared/types';

export interface People {
  persons: Map<number, PersonRow>;
  families: readonly FamilyRow[];
  parentFamByPerson: Map<number, FamilyRow>;
  spouseFamsByPerson: Map<number, FamilyRow[]>;
}

// The maps of People that a walk from one person to their relatives needs.
export type FamilyIndices = Pick<
  People,
  'persons' | 'parentFamByPerson' | 'spouseFamsByPerson'
>;

export interface Tree {
  // Empty until the first read.
  people: Readable<People>;
  // Reads the persons and their families again. It throws ApiError for a
  // failed read.
  read: () => Promise<void>;
  // Reads only the persons again, for example after a new portrait. When the
  // read fails, the old persons stay.
  readPersons: () => Promise<void>;
}

function latestRead() {
  let started = 0;
  let kept = 0;
  return {
    start: () => ++started,
    keeps(read: number) {
      if (read < kept) return false;
      kept = read;
      return true;
    }
  };
}

function familiesByPerson(families: FamilyRow[]) {
  const parentFamByPerson = new Map<number, FamilyRow>();
  const spouseFamsByPerson = new Map<number, FamilyRow[]>();
  function addSpouse(personId: number | null, fam: FamilyRow) {
    if (personId === null) return;
    const fams = spouseFamsByPerson.get(personId) ?? [];
    spouseFamsByPerson.set(personId, [...fams, fam]);
  }
  for (const fam of families) {
    for (const childId of fam.child_ids) parentFamByPerson.set(childId, fam);
    addSpouse(fam.husband_id, fam);
    addSpouse(fam.wife_id, fam);
  }
  return { families, parentFamByPerson, spouseFamsByPerson };
}

export function openTree(api: DatasetApi): Tree {
  const people = signal<People>({
    persons: new Map(),
    ...familiesByPerson([])
  });

  // Each read gets a number when it starts. The store keeps the answer of a
  // read only when it kept no answer of a later read. Else a slow, older answer
  // could put back old people. The persons and the families have separate
  // counts, because a portrait reads only the persons.
  const personReads = latestRead();
  const familyReads = latestRead();

  // Keeps the read persons and families, each only when no newer read of it was
  // kept. Either can be missing.
  function setPeople(
    persons: { read: number; rows: PersonRow[] } | null,
    families: { read: number; rows: FamilyRow[] } | null
  ) {
    const next = { ...people.get() };
    if (persons !== null && personReads.keeps(persons.read)) {
      next.persons = new Map(persons.rows.map((p) => [p.id, p]));
    }
    if (families !== null && familyReads.keeps(families.read)) {
      Object.assign(next, familiesByPerson(families.rows));
    }
    people.set(next);
  }

  return {
    people,
    async read() {
      const reads = [personReads.start(), familyReads.start()] as const;
      const [persons, families] = await Promise.all([
        api.persons(),
        api.families()
      ]);
      setPeople(
        { read: reads[0], rows: persons },
        { read: reads[1], rows: families }
      );
    },
    async readPersons() {
      try {
        const read = personReads.start();
        setPeople({ read, rows: await api.persons() }, null);
      } catch (err) {
        if (!(err instanceof ApiError)) throw err;
      }
    }
  };
}
