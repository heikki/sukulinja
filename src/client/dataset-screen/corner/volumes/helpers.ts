import { bySeries, seriesName } from '@/client/common/data/volume-labels';
import { formatBytes } from '@/client/common/ui/bytes';
import { isWhole } from '@/shared/storage';
import type {
  ChurchBookVolume,
  DownloadError,
  DownloadStatus,
  ListedBook,
  PageNumbering,
  VolumeOnDisk
} from '@/shared/types';

export type DownloadAction = 'start' | 'stop';

const WHY: Record<DownloadError, string> = {
  'unreachable': "Astia couldn't be reached",
  'no-image': 'Astia gave no image',
  'sshy': "whole volumes aren't downloaded from SSHY",
  'rescanned': 'Astia has re-scanned it; open it to switch to the new filming'
};

function ofImages(d: VolumeOnDisk) {
  return d.images === null ? `${d.cached}` : `${d.cached} of ${d.images}`;
}

function downloadLine(download: DownloadStatus, onDisk: VolumeOnDisk) {
  switch (download.state) {
    case 'queued':
      return 'Waiting to download';
    case 'downloading':
      return `Downloading ${ofImages(onDisk)}`;
    case 'stopped': {
      const why = download.error === null ? '' : `: ${WHY[download.error]}`;
      return `Stopped at ${ofImages(onDisk)}${why}`;
    }
  }
}

type Away = ChurchBookVolume['offloaded'];

type Shown = Omit<ChurchBookVolume, 'next'>;

// The result is null when it is not known, as for an offload before the app
// recorded it.
function awayText(away: NonNullable<Away>) {
  if (away.images === 0) return null;
  return `${away.images} Images, ${formatBytes(away.bytes)}`;
}

// For an Offloaded Volume, it is the offload data.
export function diskLine(volume: Shown) {
  const { offloaded } = volume;
  if (offloaded === null) return volumeLine(volume);
  const away = awayText(offloaded);
  return away === null ? 'Offloaded' : `Offloaded: ${away}`;
}

function volumeLine(volume: Shown) {
  if (!volume.digitized) return 'Not digitized';
  const { download, onDisk } = volume;
  const size = onDisk.bytes > 0 ? ` · ${formatBytes(onDisk.bytes)}` : '';
  const going =
    download?.state === 'queued' || download?.state === 'downloading';
  if (isWhole(onDisk) && !going) return `On disk${size}`;
  if (download !== null) return `${downloadLine(download, onDisk)}${size}`;
  if (onDisk.cached === 0) return 'Not on disk';
  return `${ofImages(onDisk)} Images on disk${size}`;
}

// The result is null when no parish of the install has it.
type InArchive = Pick<ChurchBookVolume, 'kind' | 'years'> & {
  archiveId: string | null;
  archive: string | null;
};

export interface ArchiveGroup<T extends InArchive> {
  archiveId: string | null;
  archive: string | null;
  books: T[];
}

// The archives are in alphabetical order, and Volumes with no archive come
// last. In each archive, the Volumes are by series and years.
export function groupByArchive<T extends InArchive>(
  books: T[]
): Array<ArchiveGroup<T>> {
  const groups = new Map<string | null, ArchiveGroup<T>>();
  for (const book of books) {
    const group = groups.get(book.archiveId) ?? {
      archiveId: book.archiveId,
      archive: book.archive,
      books: []
    };
    group.books.push(book);
    groups.set(book.archiveId, group);
  }
  return [...groups.values()]
    .toSorted((a, b) => byName(a.archive, b.archive))
    .map((g) => ({ ...g, books: g.books.toSorted(bySeries) }));
}

function byName(a: string | null, b: string | null) {
  if (a === null || b === null) {
    return (a === null ? 1 : 0) - (b === null ? 1 : 0);
  }
  return a.localeCompare(b, 'fi');
}

export function matches(
  book: Pick<ListedBook, 'label' | 'kind' | 'years'> & {
    archive?: string | null;
  },
  typed: string
) {
  const words = typed.trim().toLowerCase();
  if (words === '') return true;
  if (/^\d{4}$/u.test(words)) {
    const year = Number(words);
    return (
      book.years !== null && book.years.from <= year && year <= book.years.to
    );
  }
  return [book.label, seriesName(book.kind), book.archive ?? '']
    .join(' ')
    .toLowerCase()
    .includes(words);
}

// The part of a Volume on disk, as a percentage of its Images. It is never 100%
// before all are there, and never 0% after one is there.
function share(d: VolumeOnDisk) {
  if (d.images === null || d.images === 0) return `${d.cached} Images`;
  const pct = Math.floor((d.cached / d.images) * 100);
  if (pct === 0 && d.cached > 0) return '<1%';
  return `${Math.min(pct, 99)}%`;
}

// It is the short form of its line: only the percentage of its Images.
// `diskLine` gives the full line with the size, for its tooltip. It is "—" for
// nothing. For an Offloaded Volume, it is the part here or in the offload
// folder.
export function diskCell(volume: Shown) {
  const { offloaded, onDisk } = volume;
  if (offloaded === null) return volumeCell(volume);
  return isWhole(onDisk) ? '100%' : share(onDisk);
}

function volumeCell(volume: Shown) {
  if (!volume.digitized) return 'Not digitized';
  const { download, onDisk } = volume;
  if (download !== null && !isWhole(onDisk)) {
    return downloadCell(download, onDisk);
  }
  if (download?.state === 'downloading') return `Downloading ${share(onDisk)}`;
  if (isWhole(onDisk)) return '100%';
  if (onDisk.cached === 0) return '—';
  return share(onDisk);
}

// A download of a Volume with a new Astia scan stops until the switch to the
// new filming.
function downloadCell(download: DownloadStatus, onDisk: VolumeOnDisk) {
  if (download.state === 'queued') return 'Waiting';
  if (download.state === 'downloading') return `Downloading ${share(onDisk)}`;
  if (download.error === 'rescanned') return 'Re-scanned';
  // After a stop by hand, it shows the progress. Only a failure shows the stop.
  if (download.error === null) return share(onDisk);
  return `Stopped at ${share(onDisk)}`;
}

export function citedOf(
  book: { cited: number; citedAll: number },
  everyTree: boolean
) {
  return everyTree ? book.citedAll : book.cited;
}

function counted(k: number, one: string, many: string) {
  return k === 1 ? `1 ${one}` : `${k} ${many}`;
}

export function listSummary(
  books: Array<Pick<ChurchBookVolume, 'onDisk'> & { cited: number | null }>
) {
  const cited = books.filter((b) => (b.cited ?? 0) > 0).length;
  const downloaded = books.filter((b) => isWhole(b.onDisk)).length;
  return [
    counted(books.length, 'volume', 'volumes'),
    `${cited} cited`,
    `${downloaded} downloaded`
  ].join(' · ');
}

export function pagesCell(pages: PageNumbering) {
  switch (pages) {
    case 'counted':
      return { text: '–', title: 'No page numbers set yet' };
    case 'read':
      return {
        text: 'Started',
        title:
          'Some pages are numbered, read from the scans or set by hand. Open the volume to look them over, then mark them checked.'
      };
    case 'checked':
      return {
        text: 'Checked',
        title:
          'Looked over and marked checked: locked until unmarked, and used as they are.'
      };
    case 'none':
      return {
        text: 'None',
        title:
          'Marked as having no page numbers: a reference to it places the volume only.'
      };
  }
}
