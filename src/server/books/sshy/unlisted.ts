// The books at SSHY that Astia does not list. Each is a Volume of its own in the
// archive of the parish. Such a book has an archival code that no Volume of the
// archive has. A book without a code can be a Volume that Astia lists, so the
// module leaves it out.

import { volumeOf } from '@/server/books/astia/astia';
import type { Volume } from '@/server/books/astia/astia';
import { sshyVolumeId } from '@/shared/image-address';

import {
  codeOf,
  holdsCode,
  isReplacedFilm,
  kindsOf,
  overlap
} from './matching';
import type { Code, VolumeToMatch } from './matching';
import type { SshyBook } from './pages';

// The kinds of books that the app shows from Astia too. The app leaves out the
// lists of the dead there.
const SHOWN = [
  'rippikirja',
  'lastenkirja',
  'syntyneet',
  'vihityt',
  'kuulutetut'
];

function oneCodeOf(book: SshyBook) {
  const code = codeOf(book.code);
  return code !== null && code.from === code.to ? code : null;
}

// True when SSHY also has photographs of the original of the same book.
function isReplaced(book: SshyBook, code: Code, among: SshyBook[]) {
  return isReplacedFilm(
    book,
    among.filter((other) => {
      const its = oneCodeOf(other);
      return its !== null && holdsCode(its, code);
    })
  );
}

// True when the Volume can be the book. A Volume without a code can be it when
// the kind is the same and the years overlap.
function canBeBook(volume: VolumeToMatch, book: SshyBook, code: Code) {
  const listed = codeOf(volume.label);
  if (listed !== null) return holdsCode(listed, code);
  return (
    kindsOf(volume).includes(book.kind) &&
    (volume.years === null || overlap(volume.years, book.years!))
  );
}

// The label has the form of a label in Astia: "I Aa:38 Rippikirja (1910-1919)".
function labelOf(book: SshyBook, { series, from, suffix }: Code) {
  const [, part, letters] = /^(?<part>[IVX]+)(?<letters>[A-Z][a-z]*)$/u.exec(
    series
  )!;
  const kind = `${book.kind[0]!.toUpperCase()}${book.kind.slice(1)}`;
  const years = `${book.years!.from}-${book.years!.to}`;
  return `${part!} ${letters!}:${from}${suffix} ${kind} (${years})`;
}

export function sshyVolume(id: string, label: string, astiaHas: boolean) {
  return {
    ...volumeOf({ id, level: 'file', label, digitized: true }),
    sshy: { astiaHas }
  };
}

// The books that Astia does not list, as Volumes. `taken` has the books that
// are a Volume already.
export function unlistedBooks(
  volumes: VolumeToMatch[],
  books: SshyBook[],
  taken: Set<SshyBook>
): Array<{ volume: Volume; book: SshyBook }> {
  return books.flatMap((book) => {
    const code = oneCodeOf(book);
    if (
      code === null ||
      book.years === null ||
      !SHOWN.includes(book.kind) ||
      taken.has(book) ||
      isReplaced(book, code, books) ||
      volumes.some((v) => canBeBook(v, book, code))
    ) {
      return [];
    }
    const label = labelOf(book, code);
    return [{ volume: sshyVolume(sshyVolumeId(book.id), label, false), book }];
  });
}

// True when Astia lists and has digitized a Volume with the code of the label.
export function astiaHasCode(volumes: Volume[], label: string) {
  const code = codeOf(label);
  return (
    code !== null &&
    volumes.some((v) => {
      const listed = codeOf(v.label);
      return v.digitized && listed !== null && holdsCode(listed, code);
    })
  );
}
