// The operations on all church books of a dataset (shared/operations/books).
// They give its Book list from the Citations. They also give the Volumes that
// should hold a person, from their Facts and Citations in the tree and the
// Volumes of the parishes.

import type { BOOK_OPERATIONS } from '@/shared/operations/books';

import { astiaRefused } from './citations';
import type { DatasetServices } from './datasets/services';
import { answered } from './operations';
import type { Handlers } from './operations';

export function bookOperations({
  personDetails,
  scans
}: DatasetServices): Handlers<typeof BOOK_OPERATIONS> {
  const { bookList } = scans;
  async function listed() {
    return await bookList.all();
  }
  return astiaRefused<typeof BOOK_OPERATIONS>({
    bookList: listed,

    volumesView: async () => await scans.volumesView(),

    async listBook({ volumeId, archiveId }) {
      await bookList.add(volumeId, archiveId);
      return await listed();
    },

    async unlistBook({ volumeId }) {
      await bookList.remove(volumeId);
      return await listed();
    },

    async personBooks({ personId }) {
      const { facts, citations } = answered(personDetails(personId), 'person');
      return await scans.booksFor({ facts, citations });
    }
  });
}
