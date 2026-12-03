import type { BookSuggestion, ListedBook, VolumesView } from '@/shared/types';

import { answers, asksNothing } from './operation';
import { isId, isName } from './read';

export const BOOK_OPERATIONS = {
  // It holds the Volumes that its Citations link into, and the Volumes that a
  // person added by hand.
  bookList: asksNothing<ListedBook[]>('the church books'),

  // Each Volume has its page numbers and the steps of its buttons. The answer
  // also gives the fill of Storage.
  volumesView: asksNothing<VolumesView>('the volumes'),

  // The answer is the list.
  listBook: answers<{ volumeId: string; archiveId: string }, ListedBook[]>(
    'the book',
    '{ volumeId, archiveId }',
    ({ volumeId, archiveId }) =>
      isName(volumeId) && isName(archiveId) ? { volumeId, archiveId } : null
  ),

  // The answer is the list. A Volume that Citations of the dataset link into
  // stays.
  unlistBook: answers<{ volumeId: string }, ListedBook[]>(
    'the book',
    '{ volumeId }',
    ({ volumeId }) => (isName(volumeId) ? { volumeId } : null)
  ),

  personBooks: answers<{ personId: number }, BookSuggestion[]>(
    'the church books',
    '{ personId }',
    ({ personId }) => (isId(personId) ? { personId } : null)
  )
};
