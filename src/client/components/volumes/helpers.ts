import { isWhole } from '@/common/storage';
import type {
  BookKind,
  ChurchBookArchive,
  ChurchBookVolume,
  DownloadError,
  DownloadStatus,
  ListedBook,
  PageNumbering,
  VolumeOnDisk,
  Years
} from '@/common/types';

import { formatBytes } from '../settings/helpers';

// A requested download: a start (an Offloaded Volume comes back first), or a
// stop.
export type DownloadAction = 'start' | 'stop';

const WHY: Record<DownloadError, string> = {
  'unreachable': "Astia couldn't be reached",
  'no-image': 'Astia gave no image',
  'rescanned': 'Astia has re-scanned it; open it to switch to the new filming'
};

function ofImages(d: VolumeOnDisk) {
  return d.images === null ? `${d.cached}` : `${d.cached} of ${d.images}`;
}

// The progress of a download in this run, or the reason for its stop.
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

// The offload data of an Offloaded Volume. It is null for other Volumes.
type Away = ChurchBookVolume['offloaded'];

// A Volume as a row or the picker shows it, without its steps.
type Shown = Omit<ChurchBookVolume, 'next'>;

// The number of Images that an offload removed from the disk, and their size.
// The result is null when it is not known, as for an offload before the app
// recorded it.
export function awayText(away: NonNullable<Away>) {
  if (away.images === 0) return null;
  return `${away.images} Images, ${formatBytes(away.bytes)}`;
}

// The part of a Volume on disk and its download, in a line under its title. For
// an Offloaded Volume, it is the offload data.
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

// The parishes of the install that are not in the archives of the dataset, in
// the order of their add.
export function othersOf(own: ChurchBookArchive[], all: ChurchBookArchive[]) {
  const ids = new Set(own.map((a) => a.archiveId));
  return all.filter((a) => !ids.has(a.archiveId));
}

// Each church-book series by its short name, in the list order of the books of
// a parish. The rippikirjat come first.
export const SERIES: ReadonlyArray<{ kind: BookKind; name: string }> = [
  { kind: 'rippi', name: 'Rippikirjat' },
  { kind: 'lasten', name: 'Lastenkirjat' },
  { kind: 'kastetut', name: 'Kastetut' },
  { kind: 'vihityt', name: 'Vihityt' },
  { kind: 'haudatut', name: 'Haudatut' }
];

// The short name of a series. It is the empty string for a Volume with no
// series.
export function seriesName(kind: BookKind | null) {
  return SERIES.find((s) => s.kind === kind)?.name ?? '';
}

function seriesOrder(kind: BookKind | null) {
  const at = SERIES.findIndex((s) => s.kind === kind);
  return at === -1 ? SERIES.length : at;
}

// "1790–1796", one year, or the empty string.
export function yearsText(years: Years | null) {
  if (years === null) return '';
  return years.from === years.to
    ? `${years.from}`
    : `${years.from}–${years.to}`;
}

// Sorts by series, then by first year. A Volume with unreadable years is last
// in its series.
export function bySeries<T extends Pick<ChurchBookVolume, 'kind' | 'years'>>(
  a: T,
  b: T
) {
  const series = seriesOrder(a.kind) - seriesOrder(b.kind);
  if (series !== 0) return series;
  return (a.years?.from ?? Infinity) - (b.years?.from ?? Infinity);
}

// A Volume with its archive. The result is null when no parish of the install
// has it.
type InArchive = Pick<ChurchBookVolume, 'kind' | 'years'> & {
  archiveId: string | null;
  archive: string | null;
};

export interface ArchiveGroup<T extends InArchive> {
  archiveId: string | null;
  archive: string | null;
  books: T[];
}

// The Volumes by archive. The archives are in alphabetical order, and Volumes
// with no archive come last. In each archive, the Volumes are by series and
// years.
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

// True when the Volume matches the typed text: a year in its range, or words in
// its label, series or archive.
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

// The downloaded part of a Volume, in a table cell. It is the short form of its
// line: only the percentage of its Images. `diskLine` gives the full line with
// the size, for its tooltip. It is "—" for nothing. For an Offloaded Volume, it
// is the part here or in the offload folder.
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

// An incomplete download in a cell: its progress, or its stop point. A download
// of a Volume with a new Astia scan stops until the switch to the new filming.
function downloadCell(download: DownloadStatus, onDisk: VolumeOnDisk) {
  if (download.state === 'queued') return 'Waiting';
  if (download.state === 'downloading') return `Downloading ${share(onDisk)}`;
  if (download.error === 'rescanned') return 'Re-scanned';
  // After a stop by hand, it shows the progress. Only a failure shows the stop.
  if (download.error === null) return share(onDisk);
  return `Stopped at ${share(onDisk)}`;
}

// The number of Citations of the dataset that link into the Volume. With
// `everyTree`, it counts the Citations of every dataset.
export function citedOf(
  book: { cited: number; citedAll: number },
  everyTree: boolean
) {
  return everyTree ? book.citedAll : book.cited;
}

// The Book list in one line: the number of Volumes, the number with Citations,
// and the number that are complete on disk.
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

// An archival code at the start of an Astia label, in this form or a similar
// form: "I Aa:10", "I Aa: 10", "IAa:10", "I Aa 10b", "Aa:10".
const CODE = /^(?:[IVX]+\s*)?[A-Z][a-z]?\s*:?\s*\d+[a-z]?(?![\p{L}\d])/u;

// The archival code of a Volume, at the start of its Astia label ("I Aa:10" of
// "I Aa:10 Pää- ja rippikirjat (1790-1796)"). A label without a code becomes
// shorter. It loses the text that its series and years next to it give. The
// rest is its villages, or "–".
export function volumeCode(label: string) {
  const code = CODE.exec(label)?.[0];
  if (code !== undefined) return code.replaceAll(/\s+/gu, ' ');
  const rest = label
    .replace(/\s*\(\d{4}(?:-\d{4})?\)\s*$/u, '')
    .split(',')
    .slice(1)
    .filter((part) => !/^\s*[\d\s,-]+$/u.test(part))
    .join(',')
    .trim();
  return rest === '' ? '–' : rest;
}

// The known state of the page numbers of a Volume, in a table cell: a word, and
// its full meaning.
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
