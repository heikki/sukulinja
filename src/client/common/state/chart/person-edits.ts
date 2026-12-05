import type { DatasetApi } from '@/client/common/data/dataset-api';
import type { People, Tree } from '@/client/common/state/people/tree';
import type { MoveTarget } from '@/shared/tree-cut';
import type { NewFact, NewRelative, PersonName } from '@/shared/types';

import type { Chart } from '.';

export interface PersonEdits {
  // After the add, the chart has the relative. The result is their id, so the
  // caller can select, cite or tag them.
  addRelative: (personId: number, relative: NewRelative) => Promise<number>;
  // It adds the Fact to the person, as a new relative gets their dates.
  addFact: (personId: number, fact: NewFact) => Promise<void>;
  edit: (personId: number, name: PersonName) => Promise<void>;
  unlink: (personId: number, familyId: number) => Promise<void>;
  move: (personId: number, from: number, to: MoveTarget) => Promise<void>;
  // After the delete, the chart moves to their nearest relative if it was on
  // them.
  remove: (personId: number) => Promise<void>;
}

// The next person of the chart after a delete: a parent, else a spouse, else a
// child, else any remaining person.
export function nearestRelative(personId: number, people: People) {
  const parents = people.parentFamByPerson.get(personId);
  const spouseFams = people.spouseFamsByPerson.get(personId) ?? [];
  const candidates = [
    parents?.husband_id,
    parents?.wife_id,
    ...spouseFams.map((f) =>
      f.husband_id === personId ? f.wife_id : f.husband_id
    ),
    ...spouseFams.flatMap((f) => f.child_ids),
    ...people.persons.keys()
  ];
  return (
    candidates.find(
      (id): id is number =>
        id !== null &&
        id !== undefined &&
        id !== personId &&
        people.persons.has(id)
    ) ?? null
  );
}

// The writes name the data that they change, so the app state reads the tree
// and the panel again (refresh.ts).
export function openPersonEdits(
  api: DatasetApi,
  tree: Tree,
  chart: Chart
): PersonEdits {
  return {
    async addRelative(personId, relative) {
      return await api.addRelative({ personId, relative });
    },
    async addFact(personId, fact) {
      await api.addFact({ personId, fact });
    },
    async edit(personId, name) {
      await api.editPerson({ personId, name });
    },
    async unlink(personId, familyId) {
      await api.unlink({ personId, familyId });
    },
    async move(personId, from, to) {
      await api.move({ personId, from, to });
    },
    async remove(personId) {
      const next = nearestRelative(personId, tree.people.get());
      await api.deletePerson({ personId });
      if (next !== null) await chart.removed(personId, next);
    }
  };
}
