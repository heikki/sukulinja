// The books at SSHY that Astia does not list. Each is a Volume of its own in the
// archive of the parish. Such a book has an archival code that no Volume of the
// archive has. A book without a code can be a Volume that Astia lists, so the
// module leaves it out. But a book that can hold more than one Volume of Astia
// is a Volume too, because SSHY does not tell the parts in it.

import { volumeOf } from '@/server/books/astia/astia';
import type { Volume } from '@/server/books/astia/astia';
import { yearRange } from '@/server/common/text';
import type { Years } from '@/server/common/text';
import { sshyVolumeId } from '@/shared/image-address';

import {
  codeOf,
  holdsCode,
  isFromOriginal,
  kindsOf,
  overlap,
  sameYears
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

// True when SSHY also has photographs of the original of the same book. The
// years of the two can differ by one.
function isReplaced(book: SshyBook, among: SshyBook[]) {
  return (
    !isFromOriginal(book) &&
    among.some(
      (other) =>
        isFromOriginal(other) &&
        other.kind === book.kind &&
        other.years !== null &&
        overlap(other.years, book.years!) &&
        isSame(codeOf(other.code), codeOf(book.code)!) &&
        partOf(other) === partOf(book)
    )
  );
}

// SSHY numbers the parts of one code: "-II" in "I Aa:19-II".
function partOf(book: SshyBook) {
  return /-[IVX]+$/u.exec(book.code)?.[0] ?? '';
}

function isSame(a: Code | null, b: Code) {
  return a !== null && holdsCode(a, b);
}

// True when the Volume can be the book. The years overlap, and the code is the
// same. SSHY has codes that Astia gives to a much older book. A Volume without a
// code can be it when the kind is the same.
function canBeBook(volume: VolumeToMatch, book: SshyBook, code: Code) {
  if (volume.years !== null && !overlap(volume.years, book.years!)) {
    return false;
  }
  const listed = codeOf(volume.label);
  return listed === null
    ? kindsOf(volume).includes(book.kind)
    : holdsCode(listed, code);
}

// The label has the form of a label in Astia: "I Aa:38 Rippikirja (1910-1919)".
function labelOf(book: SshyBook, { series, from, suffix }: Code) {
  const [, part, letters] = /^(?<part>[IVX]+)(?<letters>[A-Z][a-z]*)$/u.exec(
    series
  )!;
  const kind = `${book.kind[0]!.toUpperCase()}${book.kind.slice(1)}`;
  const years = `${book.years!.from}-${book.years!.to}`;
  return `${part!} ${letters!}:${from}${suffix}${partOf(book)} ${kind} (${years})`;
}

export function sshyVolume(id: string, label: string, astiaHas: boolean) {
  return {
    ...volumeOf({ id, level: 'file', label, digitized: true }),
    sshy: { astiaHas }
  };
}

// A book that can hold more than one Volume of Astia, as a Volume of its own. It
// has no code, so its film is in the label: "Rippikirja, MKO166-205
// (1890-1899)".
export function wholeBook(book: SshyBook) {
  const kind = `${book.kind[0]!.toUpperCase()}${book.kind.slice(1)}`;
  const years = `${book.years!.from}-${book.years!.to}`;
  const label = `${kind}, ${book.film} (${years})`;
  return { volume: sshyVolume(sshyVolumeId(book.id), label, false), book };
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
      isReplaced(book, books) ||
      volumes.some((v) => canBeBook(v, book, code))
    ) {
      return [];
    }
    const label = labelOf(book, code);
    return [{ volume: sshyVolume(sshyVolumeId(book.id), label, false), book }];
  });
}

function overlaps(a: Years | null, b: Years | null) {
  return a === null || b === null || overlap(a, b);
}

// True when Astia has digitized the book of the label. A book without a code
// holds the Volumes of the same kind and the same years, so Astia must have each
// of them.
export function astiaHasBook(volumes: Volume[], label: string) {
  const code = codeOf(label);
  const years = yearRange(label);
  if (code !== null) {
    return volumes.some((v) => {
      const listed = codeOf(v.label);
      return (
        v.digitized &&
        listed !== null &&
        holdsCode(listed, code) &&
        overlaps(v.years, years)
      );
    });
  }
  const kinds = kindsOf({ label });
  const parts = volumes.filter(
    (v) =>
      v.years !== null &&
      years !== null &&
      sameYears(v.years, years) &&
      kindsOf(v).some((kind) => kinds.includes(kind))
  );
  return parts.length > 0 && parts.every((v) => v.digitized);
}
