import { signal } from '@lit-labs/signals';

import type { DatasetApi } from '@/client/common/data/dataset-api';
import { Latest } from '@/client/common/state/store';
import type { Readable } from '@/client/common/state/store';
import type { FactFields, NewFact } from '@/shared/types';

import type { Selected } from './selected';

// Adds, changes and deletes the Facts of the Selected person. Each action
// throws ApiError for a refusal.
export interface Facts {
  // The places in the Facts of the dataset, with the most named first, for
  // suggestions in the form. It is empty until they come.
  places: Readable<string[]>;
  loadPlaces: () => void;
  add: (fact: NewFact) => Promise<void>;
  edit: (factId: number, fields: FactFields) => Promise<void>;
  remove: (factId: number) => Promise<void>;
}

export function openFacts(api: DatasetApi, selected: Selected): Facts {
  const places = signal<string[]>([]);
  const req = new Latest();

  async function loadPlaces() {
    const all = await req.run(async (s) => await api.places(s));
    if (all !== undefined && all !== null) places.set(all);
  }

  function person() {
    const id = selected.id.get();
    if (id === null) throw new Error('no one is selected');
    return id;
  }

  return {
    places,
    loadPlaces() {
      void loadPlaces();
    },
    async add(fact) {
      await api.addFact({ personId: person(), fact });
    },
    async edit(factId, fields) {
      await api.editFact({ personId: person(), factId, fields });
    },
    async remove(factId) {
      await api.deleteFact({ personId: person(), factId });
    }
  };
}
