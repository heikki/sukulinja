// The operations on all the church books of a dataset. They cover the Book
// list, with adding and removing Volumes, and the Volumes view. They also give
// the Volumes that the Facts of a person point to.

import type { BookSuggestion, ListedBook, VolumesView } from '@/common/types';

import { answers, asksNothing } from './operation';
import { isId, isName } from './read';

export const BOOK_OPERATIONS = {
  // The Book list of the dataset, by archive. It holds the Volumes that its
  // Citations link into, and the Volumes that a person added by hand.
  bookList: asksNothing<ListedBook[]>('the church books'),

  // The Volumes view: the Volumes of the Book list, then every other Volume on
  // this computer. Each Volume has its page numbers and the steps of its
  // buttons. The answer also gives the fill of Storage.
  volumesView: asksNothing<VolumesView>('the volumes'),

  // Adds a Volume of the archive to the Book list. The answer is the list.
  listBook: answers<{ volumeId: string; archiveId: string }, ListedBook[]>(
    'the book',
    '{ volumeId, archiveId }',
    ({ volumeId, archiveId }) =>
      isName(volumeId) && isName(archiveId) ? { volumeId, archiveId } : null
  ),

  // Removes a Volume that a person added by hand from the Book list. The answer
  // is the list. A Volume that Citations of the dataset link into stays.
  unlistBook: answers<{ volumeId: string }, ListedBook[]>(
    'the book',
    '{ volumeId }',
    ({ volumeId }) => (isName(volumeId) ? { volumeId } : null)
  ),

  // The Expected entries of a person, in the order of the life. Each one has
  // the parishes of the search and the Volumes that fit.
  personBooks: answers<{ personId: number }, BookSuggestion[]>(
    'the church books',
    '{ personId }',
    ({ personId }) => (isId(personId) ? { personId } : null)
  )
};
