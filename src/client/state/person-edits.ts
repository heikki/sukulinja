import type { DatasetApi } from '@/client/dataset-api';
import type { MoveTarget } from '@/common/tree-cut';
import type { NewRelative, PersonName } from '@/common/types';

import type { Chart, People } from './chart';
import type { Selected } from './selected';

// Changes the people of the tree. It puts a relative of a person in place, as a
// new person or a person from the tree. It changes the name and sex of a
// person, removes them from a family, and deletes them. Each action throws
// ApiError for a refusal.
export interface PersonEdits {
  // After the add, the chart has the relative. The result is their id, so the
  // caller can select, cite or tag them.
  addRelative: (personId: number, relative: NewRelative) => Promise<number>;
  // After the change, the chart and the panel read the person again.
  edit: (personId: number, name: PersonName) => Promise<void>;
  // After the removal from the family, the chart and the panel read the tree
  // again.
  unlink: (personId: number, familyId: number) => Promise<void>;
  // After the move to another family, the chart and the panel read the tree
  // again.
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
      (id): id is number => id !== null && id !== undefined && id !== personId
    ) ?? null
  );
}

export function openPersonEdits(
  api: DatasetApi,
  chart: Chart,
  selected: Selected
): PersonEdits {
  return {
    async addRelative(personId, relative) {
      const id = await api.addRelative({ personId, relative });
      await chart.relinked();
      return id;
    },
    async edit(personId, name) {
      await api.editPerson({ personId, name });
      await Promise.all([chart.reloadPeople(), selected.refresh()]);
    },
    async unlink(personId, familyId) {
      await api.unlink({ personId, familyId });
      await Promise.all([chart.relinked(), selected.refresh()]);
    },
    async move(personId, from, to) {
      await api.move({ personId, from, to });
      await Promise.all([chart.relinked(), selected.refresh()]);
    },
    async remove(personId) {
      const next = nearestRelative(personId, chart.people.get());
      await api.deletePerson({ personId });
      if (next !== null) await chart.removed(personId, next);
    }
  };
}
