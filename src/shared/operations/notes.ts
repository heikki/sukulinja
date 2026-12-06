import { writes } from './operation';
import { isId, isString } from './read';

// A note write reads the details of the person again.
export const NOTE_OPERATIONS = {
  // With `factId` null, the note is of the person. The answer is the id of the
  // note.
  addNote: writes<
    { personId: number; factId: number | null; text: string },
    number
  >(
    'Adding the note',
    '{ personId, factId, text }',
    ({ personId, factId, text }) =>
      isId(personId) && (factId === null || isId(factId)) && isString(text)
        ? { personId, factId, text }
        : null,
    ['person']
  ),

  editNote: writes<
    { personId: number; noteId: number; text: string },
    undefined
  >(
    'Saving the note',
    '{ personId, noteId, text }',
    ({ personId, noteId, text }) =>
      isId(personId) && isId(noteId) && isString(text)
        ? { personId, noteId, text }
        : null,
    ['person']
  ),

  deleteNote: writes<{ personId: number; noteId: number }, undefined>(
    'Deleting the note',
    '{ personId, noteId }',
    ({ personId, noteId }) =>
      isId(personId) && isId(noteId) ? { personId, noteId } : null,
    ['person']
  )
};
