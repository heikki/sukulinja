import type { DatasetApi } from '@/client/common/data/dataset-api';

import type { Selected } from './selected';

// Adds, changes and deletes the notes of the Selected person and of their
// Facts. Each action throws ApiError for a refusal.
export interface Notes {
  // With `factId` null, the note is of the person.
  add: (factId: number | null, text: string) => Promise<void>;
  edit: (noteId: number, text: string) => Promise<void>;
  remove: (noteId: number) => Promise<void>;
}

export function openNotes(api: DatasetApi, selected: Selected): Notes {
  function person() {
    const id = selected.id.get();
    if (id === null) throw new Error('no one is selected');
    return id;
  }

  return {
    async add(factId, text) {
      await api.addNote({ personId: person(), factId, text });
    },
    async edit(noteId, text) {
      await api.editNote({ personId: person(), noteId, text });
    },
    async remove(noteId) {
      await api.deleteNote({ personId: person(), noteId });
    }
  };
}
