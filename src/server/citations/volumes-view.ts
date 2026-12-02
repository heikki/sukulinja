// The Volumes view as one answer. First comes the Book list of the dataset,
// then the lists of the other datasets. Then come the other Volumes with data
// on this computer. Each Volume has its counts of linked Citations in this
// dataset and in all datasets. It also has its page numbers and the steps of
// its buttons. The answer also has the fill of Storage.

import type {
  ChurchBookVolume,
  ListedBook,
  PageNumbering,
  StorageStatus,
  VolumesRow,
  VolumesView
} from '@/common/types';

import { AstiaError } from './astia/astia';
import type { HereBook } from './astia/church-books';

interface Sources {
  // The Book list of the dataset. It throws AstiaError when Astia does not
  // answer.
  listed: () => Promise<ListedBook[]>;
  // The Book list of every other dataset. A list is left out when Astia does
  // not answer for it. All are left out when Astia does not answer for this
  // dataset.
  elsewhere: () => Promise<ListedBook[][]>;
  // Every Volume with data on this computer.
  here: () => Promise<HereBook[]>;
  // The known data of the page numbers of a Volume.
  pagesOf: (volumeId: string) => Promise<PageNumbering>;
  storage: () => Promise<StorageStatus>;
}

// The steps of the buttons of a Volume. These are the Storage steps. Sometimes
// Storage has no trash step and no data of the Volume is here. Then a Volume
// that a person added and that nothing cites gets a step that removes it from
// the Book list.
function stepsOf(
  { next, onDisk }: ChurchBookVolume,
  { onList, added, cited }: Of
): VolumesRow['steps'] {
  const unlist = onList && added && cited === 0 && onDisk.bytes === 0;
  return {
    move: next.move,
    trash: next.trash ?? (unlist ? 'unlist' : null)
  };
}

type Of = Pick<VolumesRow, 'onList' | 'added' | 'cited' | 'citedAll'>;

async function rowOf(
  book: HereBook,
  of: Of,
  pagesOf: Sources['pagesOf']
): Promise<VolumesRow> {
  const { next: _, ...rest } = book;
  return {
    ...rest,
    ...of,
    pages: await pagesOf(book.id),
    steps: stepsOf(book, of)
  };
}

// The Book list, or null when Astia does not answer.
async function listedOrNot(listed: Sources['listed']) {
  try {
    return await listed();
  } catch (err) {
    if (err instanceof AstiaError) return null;
    throw err;
  }
}

// The number of Citations of all datasets that link into each Volume, by Volume
// id.
function countsOf(lists: ListedBook[][]) {
  const counts = new Map<string, number>();
  for (const b of lists.flat()) {
    counts.set(b.id, (counts.get(b.id) ?? 0) + b.cited);
  }
  return counts;
}

export async function volumesView({
  listed,
  elsewhere,
  here,
  pagesOf,
  storage
}: Sources): Promise<VolumesView> {
  const [list, theirs, others, status] = await Promise.all([
    listedOrNot(listed),
    elsewhere(),
    here(),
    storage()
  ]);
  const own = list ?? [];
  // Without the list of this dataset, the other lists would give too low a
  // count.
  const lists = list === null ? [] : theirs;
  const counts = countsOf([own, ...lists]);
  function citedAll(id: string) {
    return counts.get(id) ?? 0;
  }
  const seen = new Set(own.map((b) => b.id));
  // Each Volume one time: on another Book list, or only on this computer.
  const listedThere: HereBook[] = lists
    .flat()
    .map(({ cited: _, added: __, ...b }) => b);
  const rest = [...listedThere, ...others].filter((b) => {
    if (seen.has(b.id)) return false;
    seen.add(b.id);
    return true;
  });
  const rows = await Promise.all([
    ...own.map(
      async ({ cited, added, ...b }) =>
        await rowOf(
          b,
          { onList: true, added, cited, citedAll: citedAll(b.id) },
          pagesOf
        )
    ),
    ...rest.map(
      async (b) =>
        await rowOf(
          b,
          { onList: false, added: false, cited: 0, citedAll: citedAll(b.id) },
          pagesOf
        )
    )
  ]);
  return { rows, listed: list !== null, storage: status };
}
