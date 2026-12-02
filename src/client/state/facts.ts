import { signal } from '@lit-labs/signals';

import type { DatasetApi } from '@/client/dataset-api';
import type { FactFields, NewFact } from '@/common/types';

import { Latest } from './latest';
import type { Readable, Selected } from './selected';

// Adds, changes and deletes the Facts of the Selected person. Each action
// throws ApiError for a refusal. After a save, the state reads the details of
// the person again, and also the people of the chart, because a birth or death
// gives their years.
export interface Facts {
  // The places in the Facts of the dataset, with the most named first, for
  // suggestions in the form. It is empty until they come.
  places: Readable<string[]>;
  // Asks for them when a form opens.
  loadPlaces: () => void;
  add: (fact: NewFact) => Promise<void>;
  edit: (factId: number, fields: FactFields) => Promise<void>;
  remove: (factId: number) => Promise<void>;
}

export function openFacts(
  api: DatasetApi,
  selected: Selected,
  { saved }: { saved: () => void }
): Facts {
  const places = signal<string[]>([]);
  const req = new Latest();

  async function loadPlaces() {
    const all = await req.run(async (s) => await api.places(s));
    if (all !== undefined && all !== null) places.set(all);
  }

  // The Selected person. The panel shows the Facts of this person.
  function person() {
    const id = selected.id.get();
    if (id === null) throw new Error('no one is selected');
    return id;
  }

  async function after(saving: Promise<unknown>) {
    await saving;
    saved();
    await selected.refresh();
  }

  return {
    places,
    loadPlaces() {
      void loadPlaces();
    },
    async add(fact) {
      await after(api.addFact({ personId: person(), fact }));
    },
    async edit(factId, fields) {
      await after(api.editFact({ personId: person(), factId, fields }));
    },
    async remove(factId) {
      await after(api.deleteFact({ personId: person(), factId }));
    }
  };
}
