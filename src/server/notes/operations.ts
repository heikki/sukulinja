import { answered, notFound } from '@/server/common/operations';
import type { Handlers } from '@/server/common/operations';
import type { NOTE_OPERATIONS } from '@/shared/operations/notes';

import type { Notes } from './notes';

export function noteOperations(notes: Notes): Handlers<typeof NOTE_OPERATIONS> {
  return {
    addNote: ({ personId, factId, text }) =>
      answered(
        notes.add(personId, factId, text),
        factId === null ? 'person' : 'fact'
      ).id,
    editNote({ personId, noteId, text }) {
      answered(notes.edit(personId, noteId, text), 'note');
    },
    deleteNote({ personId, noteId }) {
      if (!notes.remove(personId, noteId)) throw notFound('note');
    }
  };
}
