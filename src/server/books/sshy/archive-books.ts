// This module tells what each book at SSHY is in the archive of its parish. A
// book can be a Volume that Astia lists, alone or with other books. It can be a
// Volume of its own, or the app leaves it out. After the first use of a Volume,
// its books stay in that Volume only. The rules can find another place for a
// book later, but the book does not move.
//
// The code decides first. Without a code, the kind and the years of the book
// tell the Volume. When the module is not sure, it finds nothing.

import { volumeOf } from '@/server/books/astia/astia';
import type { Volume } from '@/server/books/astia/astia';
import { folded, yearRange } from '@/server/common/text';
import type { Years } from '@/server/common/text';
import { sshyVolumeId } from '@/shared/image-address';

import { codeOf, holdsCode } from './codes';
import type { Code } from './codes';
import type { SshyLink } from './links';
import type { SshyBook } from './pages';

// -------------------------------------------------------------------- years

// Years that are not known can be any years.
function overlaps(a: Years | null, b: Years | null) {
  return a === null || b === null || (a.from <= b.to && b.from <= a.to);
}

function covers(a: Years, b: Years) {
  return a.from <= b.from && b.to <= a.to;
}

function sameYears(a: Years, b: Years) {
  return a.from === b.from && a.to === b.to;
}

// -------------------------------------------------------------------- kinds

// The kinds of books at SSHY that the rules know, and the words of each in the
// label of a Volume. Any other kind there, such as a list of births and
// marriages together, has no match by its kind.
const KINDS: ReadonlyArray<[string, RegExp]> = [
  ['rippikirja', /rippi/u],
  ['lastenkirja', /lasten/u],
  ['syntyneet', /synty|kaste/u],
  ['vihityt', /vihi/u],
  ['kuulutetut', /kuulut/u],
  ['kuolleet', /kuoll|haud/u]
];

// A Volume can hold more than one kind: "Kuulutettujen ja vihittyjen
// luettelot".
function kindsOf(volume: Pick<Volume, 'label'>) {
  const label = folded(volume.label);
  return KINDS.flatMap(([kind, words]) => (words.test(label) ? [kind] : []));
}

// A rippikirja and a lastenkirja can have the same code at SSHY. They are two
// Volumes in Astia.
function isOtherMainBook(volume: Volume, book: SshyBook) {
  const main = ['rippikirja', 'lastenkirja'];
  const kinds = kindsOf(volume).filter((kind) => main.includes(kind));
  return (
    kinds.length > 0 && main.includes(book.kind) && !kinds.includes(book.kind)
  );
}

// The kinds of books that the app shows from Astia too. The app leaves out the
// lists of the dead there.
const SHOWN = [
  'rippikirja',
  'lastenkirja',
  'syntyneet',
  'vihityt',
  'kuulutetut'
];

// -------------------------------------------------- codes that can be missing

// True when the code of the book is the one code of the Volume.
function sameCode(volume: Code, book: Code) {
  return (
    holdsCode(book, volume) &&
    volume.from === volume.to &&
    book.from === book.to
  );
}

// The result is null for a book without a code, and for a range of codes.
function oneCodeOf(book: SshyBook) {
  const code = codeOf(book.code);
  return code !== null && code.from === code.to ? code : null;
}

// SSHY numbers the parts of one code: "-II" in "I Aa:19-II".
function partOf(book: SshyBook) {
  return /-[IVX]+$/u.exec(book.code)?.[0] ?? '';
}

// For a Volume that Astia lists: false when the codes tell that the book is
// another Volume. The callers compare the kind and the years.
function canBe(volume: Volume, book: SshyBook) {
  const code = codeOf(volume.label);
  if (code === null || book.code === '') return true;
  const other = codeOf(book.code);
  return other !== null && holdsCode(other, code);
}

// For a book that Astia can lack: true when the Volume can be the book. The years
// overlap, and the code is the same. SSHY has codes that Astia gives to a much
// older book. A Volume without a code can be it when the kind is the same.
function canBeBook(volume: Volume, book: SshyBook, code: Code) {
  if (!overlaps(volume.years, book.years)) return false;
  const listed = codeOf(volume.label);
  return listed === null
    ? kindsOf(volume).includes(book.kind)
    : holdsCode(listed, code);
}

// ----------------------------------------------------------- films, originals

// Photographs of the original book, not of a film: "AP", "AP_I".
function isFromOriginal(book: SshyBook) {
  return /^AP(?![A-Za-z])/u.test(book.film);
}

// True when SSHY also has photographs of an original that is the same book. SSHY
// keeps the film then.
function hasOriginal(
  book: SshyBook,
  among: SshyBook[],
  isSame: (original: SshyBook) => boolean
) {
  return (
    !isFromOriginal(book) &&
    among.some(
      (other) =>
        isFromOriginal(other) &&
        other.kind === book.kind &&
        other.years !== null &&
        isSame(other)
    )
  );
}

// For a Volume that Astia lists. Many books have no code there, so the original
// must have all the years of the film.
function isReplacedFilm(book: SshyBook, among: SshyBook[]) {
  return hasOriginal(book, among, (o) => covers(o.years!, book.years!));
}

// For a book that Astia lacks. The code and the part tell that the two are the
// same book, so their years can differ by one.
function isReplacedUnlisted(book: SshyBook, code: Code, among: SshyBook[]) {
  return hasOriginal(book, among, (o) => {
    const other = codeOf(o.code);
    return (
      other !== null &&
      holdsCode(other, code) &&
      partOf(o) === partOf(book) &&
      overlaps(o.years, book.years)
    );
  });
}

// --------------------------------------------- the Volumes that Astia lists

// One Volume can be many books at SSHY, for example the baptisms, marriages and
// burials of one code.
function byCode(volume: Volume, books: SshyBook[]) {
  const code = codeOf(volume.label);
  const { years } = volume;
  if (code === null || years === null) return [];
  const same = books.filter((b) => {
    const other = codeOf(b.code);
    return (
      other !== null &&
      sameCode(code, other) &&
      b.years !== null &&
      overlaps(b.years, years) &&
      !isOtherMainBook(volume, b)
    );
  });
  return same.filter((b) => !isReplacedFilm(b, same));
}

// The books that follow one another and together have the years. The result is
// empty when a book is missing, or when there is one too many.
function inARow(books: SshyBook[], years: Years) {
  const row = books.toSorted((a, b) => a.years!.from - b.years!.from);
  const follows = row.every((book, i) => {
    const last = row[i - 1]?.years;
    const { from } = book.years!;
    return last === undefined || last === null
      ? from === years.from
      : from === last.to || from === last.to + 1;
  });
  return follows && row.at(-1)?.years?.to === years.to ? row : [];
}

// Without a code that decides, the kind and the years tell the book. The result
// is empty when another Volume or another book fits too, or when the Volume
// holds more than one kind.
function byKindAndYears(
  volume: Volume,
  volumes: Volume[],
  books: SshyBook[],
  isReplaced: (book: SshyBook) => boolean
) {
  const { years } = volume;
  const [kind, ...more] = kindsOf(volume);
  if (kind === undefined || more.length > 0 || years === null) return [];
  const others = volumes.filter(
    (v) => v !== volume && kindsOf(v).includes(kind)
  );
  function isOfOther(of: Years) {
    return others.some((v) => v.years !== null && sameYears(v.years, of));
  }
  if (isOfOther(years)) return [];
  const within = books.filter(
    (b) =>
      b.kind === kind &&
      b.years !== null &&
      covers(years, b.years) &&
      canBe(volume, b) &&
      !isReplaced(b)
  );
  const same = within.filter((b) => sameYears(b.years!, years));
  if (same.length > 0) return same.length === 1 ? same : [];
  return within.some((b) => isOfOther(b.years!)) ? [] : inARow(within, years);
}

// Volumes that divide the same kind and the same years, such as "I Haapakoski -
// Längelmäki" and "II Maavesi - Siikamäki", and the books of these years. SSHY
// does not tell which parts a book holds.
interface Parted {
  parts: Volume[];
  books: SshyBook[];
}

// The groups of parts among `left`, the Volumes that no code matched. When Astia
// has Images of a part, the books can be that part, so there is no group.
function partedBooks(
  volumes: Volume[],
  left: Volume[],
  books: SshyBook[]
): Parted[] {
  const groups = Map.groupBy(left, (v) => {
    const [kind, ...more] = kindsOf(v);
    return kind === undefined || more.length > 0 || v.years === null
      ? null
      : `${kind} ${v.years.from}-${v.years.to}`;
  });
  return [...groups].flatMap(([key, parts]) => {
    const [first] = parts;
    if (key === null || first === undefined) return [];
    const [kind] = kindsOf(first);
    const same = volumes.filter(
      (v) =>
        kindsOf(v).includes(kind!) &&
        v.years !== null &&
        sameYears(v.years, first.years!)
    );
    // A Volume of two kinds that no code matched can be the book too.
    const unsure = same.some(
      (v) => v.digitized || (left.includes(v) && !parts.includes(v))
    );
    if (same.length === 1 || unsure) return [];
    const fits = books.filter(
      (b) =>
        b.kind === kind &&
        b.years !== null &&
        sameYears(b.years, first.years!) &&
        parts.some((v) => canBe(v, b))
    );
    if (fits.length === 0) return [];
    // When there is an original for each part, the films are the same books.
    const originals = fits.filter(isFromOriginal);
    return [
      { parts, books: originals.length >= parts.length ? originals : fits }
    ];
  });
}

// The books of the parish that together are each Volume of its archive, by the
// id of the Volume. The code decides first. A Volume that is not in `matches`
// has no sure match. `parted` has the books that can hold more than one Volume.
function matchBooks(volumes: Volume[], books: SshyBook[]) {
  const matches = new Map<string, SshyBook[]>();
  for (const volume of volumes) {
    const found = byCode(volume, books);
    if (found.length > 0) matches.set(volume.id, found);
  }
  const taken = new Set([...matches.values()].flat());
  const left = books.filter((b) => !taken.has(b));
  function isReplaced(book: SshyBook) {
    return isReplacedFilm(book, books);
  }
  const open = volumes.filter((volume) => !matches.has(volume.id));
  const parted = partedBooks(volumes, open, left).filter((group) => {
    const [only, ...more] = group.parts;
    if (more.length > 0) return true;
    // The codes gave the other parts.
    matches.set(only!.id, group.books);
    return false;
  });
  const guesses = open
    .filter((volume) => !matches.has(volume.id))
    .map((volume) => ({
      volume,
      found: byKindAndYears(volume, volumes, left, isReplaced)
    }))
    .filter((guess) => guess.found.length > 0);
  for (const guess of guesses) {
    // Two Volumes that want the same book are not sure.
    const shared = guesses.some(
      (other) =>
        other !== guess && other.found.some((b) => guess.found.includes(b))
    );
    if (!shared) matches.set(guess.volume.id, guess.found);
  }
  return { matches, parted: parted.flatMap((group) => group.books) };
}

// ------------------------------------------------------ Volumes of their own

function kindName({ kind }: SshyBook) {
  return `${kind[0]!.toUpperCase()}${kind.slice(1)}`;
}

function yearsText({ years }: SshyBook) {
  return `${years!.from}-${years!.to}`;
}

// The label has the form of a label in Astia: "I Aa:38 Rippikirja (1910-1919)".
function labelOf(book: SshyBook, { series, from, suffix }: Code) {
  const [, part, letters] = /^(?<part>[IVX]+)(?<letters>[A-Z][a-z]*)$/u.exec(
    series
  )!;
  return `${part!} ${letters!}:${from}${suffix}${partOf(book)} ${kindName(book)} (${yearsText(book)})`;
}

// The Volume with Images from SSHY.
function fromSshy(volume: Volume, astiaHas: boolean): Volume {
  return { ...volume, digitized: true, sshy: { astiaHas } };
}

function ownVolume(id: string, label: string, astiaHas: boolean) {
  const volume = volumeOf({ id, level: 'file', label, digitized: true });
  return fromSshy(volume, astiaHas);
}

// A book that can hold more than one Volume has no code, so its film is in the
// label: "Rippikirja, MKO166-205 (1890-1899)".
function wholeLabel(book: SshyBook) {
  return `${kindName(book)}, ${book.film} (${yearsText(book)})`;
}

// The label of a book that Astia does not list. Its archival code is one that no
// Volume of the archive has. The result is null for any other book. A book
// without a code can be a Volume that Astia lists.
function unlistedLabel(book: SshyBook, volumes: Volume[], books: SshyBook[]) {
  const code = oneCodeOf(book);
  return code === null ||
    book.years === null ||
    !SHOWN.includes(book.kind) ||
    isReplacedUnlisted(book, code, books) ||
    volumes.some((v) => canBeBook(v, book, code))
    ? null
    : labelOf(book, code);
}

// ------------------------------------------------------------------ the list

// `books` has the books at SSHY that the first use of the Volume keeps. It is
// empty for a used Volume, and for a Volume with no Images from SSHY.
export interface ArchiveVolume {
  volume: Volume;
  books: SshyBook[];
}

interface Archive {
  id: string;
  // The Volumes that Astia lists. `digitized` tells if Astia has Images now.
  volumes: Volume[];
  // The books of the parish at SSHY.
  books: SshyBook[];
  // The used Volumes of every archive, by their ids.
  kept: ReadonlyMap<string, SshyLink>;
}

// Gives every Volume of the archive. The Volumes that Astia lists come first.
// Then come the used Volumes of their own, and then the other books.
export function listArchive({
  id: archive,
  volumes,
  books,
  kept
}: Archive): ArchiveVolume[] {
  const { matches, parted } = matchBooks(volumes, books);
  const used = new Set(
    [...kept.values()].flatMap((link) => link.books.map((b) => b.id))
  );
  const matched = new Set([...matches.values()].flat());

  function listed(volume: Volume): ArchiveVolume {
    if (kept.has(volume.id)) {
      return { volume: fromSshy(volume, volume.digitized), books: [] };
    }
    const same = matches.get(volume.id) ?? [];
    // Without one of its books, the Volume would miss Images.
    if (
      volume.digitized ||
      same.length === 0 ||
      same.some((b) => used.has(b.id))
    ) {
      return { volume, books: [] };
    }
    return { volume: fromSshy(volume, false), books: same };
  }

  function own(book: SshyBook, label: string): ArchiveVolume {
    const volume = ownVolume(sshyVolumeId(book.id), label, false);
    return { volume, books: [book] };
  }

  const usedOwn = [...kept]
    .filter(([, link]) => link.archive === archive)
    .map(([id, { label, astiaHas }]) => ({
      volume: ownVolume(id, label, astiaHas || astiaHasBook(volumes, label)),
      books: []
    }));
  const free = books.filter((b) => !used.has(b.id) && !matched.has(b));
  const unlisted = free.flatMap((book) => {
    if (parted.includes(book)) return [];
    const label = unlistedLabel(book, volumes, books);
    return label === null ? [] : [own(book, label)];
  });
  const whole = free
    .filter((book) => parted.includes(book))
    .map((book) => own(book, wholeLabel(book)));
  return [...volumes.map(listed), ...usedOwn, ...unlisted, ...whole];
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
