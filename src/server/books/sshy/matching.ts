// Finds the books at SSHY that are one Volume of Astia. Both sites give the
// archival code of a book ("I Ab:7"), but not of every book. Without a code, the
// kind and the years of the book tell the Volume. A code is the same in many
// parishes, so the module first finds the parish of the archive at SSHY. When
// it is not sure, it finds nothing.

import type { Volume } from '@/server/books/astia/astia';
import { folded } from '@/server/common/text';
import type { Years } from '@/server/common/text';

import type { SshyBook, SshyParish } from './pages';

// "Juva - Jockas" gives both names.
function namesOf(parish: SshyParish) {
  return folded(parish.name)
    .split(' - ')
    .map((name) => name.trim());
}

function onlyOne<T>(found: T[]) {
  return found.length === 1 ? found[0]! : null;
}

// The name of the parish in the genitive, from the title of its archive:
// "Pieksämäen seurakunnan arkisto". The result is null for a title of another
// form, such as "Mikkelin maaseurakunnan arkisto". Such a name can mean one of
// many parishes.
function genitiveOf(title: string) {
  const name = /^(?<name>\S+) seurakunnan arkisto\b/iu.exec(title)?.groups
    ?.name;
  return name === undefined ? null : folded(name);
}

// The consonants before the last vowel of a name, and how they change in the
// genitive: "Lappi" and "Lapin", "Virolahti" and "Virolahden".
const GRADES: ReadonlyArray<[RegExp, string]> = [
  [/(?<=[kpt])[kpt](?=.$)/u, ''],
  [/(?<=n)t(?=.$)/u, 'n'],
  [/(?<=l)t(?=.$)/u, 'l'],
  [/(?<=r)t(?=.$)/u, 'r'],
  [/(?<=n)k(?=.$)/u, 'g'],
  [/[st](?=.$)/u, 'd'],
  [/p(?=.$)/u, 'v'],
  [/k(?=.$)/u, '']
];

// Every form that the genitive of the name can have. A form that is no real
// word matches no archive.
function genitivesOf(name: string) {
  const stems = [name, ...GRADES.map(([from, to]) => name.replace(from, to))];
  return [
    // "Juva" and "Juvan", "Haukivuori" and "Haukivuoren".
    ...stems.flatMap((stem) => [`${stem}n`, stem.replace(/i$/u, 'en')]),
    // "Savitaipale" and "Savitaipaleen", "Nurmes" and "Nurmeksen".
    name.replace(/e$/u, 'een'),
    name.replace(/s$/u, 'ksen'),
    // "Joroinen" and "Joroisten".
    name.replace(/inen$/u, 'isen'),
    name.replace(/inen$/u, 'isten')
  ];
}

// The parish at SSHY with a name that is one of the spellings of the archive.
// Without such a name, the title of the archive tells the parish. The result is
// null when there is no such parish, or more than one.
export function parishOf(
  archive: { title: string | null; spellings: string[] },
  parishes: SshyParish[]
) {
  const spellings = new Set(archive.spellings.map(folded));
  const spelled = parishes.filter((p) =>
    namesOf(p).some((name) => spellings.has(name))
  );
  if (spelled.length > 0) return onlyOne(spelled);
  const genitive = archive.title === null ? null : genitiveOf(archive.title);
  if (genitive === null) return null;
  return onlyOne(
    parishes.filter((p) =>
      namesOf(p).some((name) => genitivesOf(name).includes(genitive))
    )
  );
}

// The Roman number can be missing, and then it is I. SSHY also writes "IA.b:12"
// for "I Ab:12". A range of codes ("I Aa:23-24") is more than one Volume.
const CODE =
  /^(?<part>[IVX]+)? ?(?<letter>[A-Z])\.?(?<small>[a-z]{0,2}) ?: ?(?<number>\d+)(?<suffix>[a-z]?)(?:-(?<last>\d+))?/u;

export interface Code {
  series: string;
  from: number;
  to: number;
  // "a" in "I Ea:1a".
  suffix: string;
}

// The archival code at the start of the text. The result is null when there is
// none.
export function codeOf(text: string): Code | null {
  const found = CODE.exec(text)?.groups;
  if (found === undefined) return null;
  const from = Number(found.number);
  return {
    series: `${found.part ?? 'I'}${found.letter!}${found.small!}`,
    from,
    to: found.last === undefined ? from : Number(found.last),
    suffix: found.suffix!
  };
}

// True when the code of the book is the one code of the Volume.
function sameCode(volume: Code, book: Code) {
  return (
    holdsCode(book, volume) &&
    volume.from === volume.to &&
    book.from === book.to
  );
}

export function holdsCode(book: Code, volume: Code) {
  return (
    book.series === volume.series &&
    book.suffix === volume.suffix &&
    book.from <= volume.from &&
    volume.to <= book.to
  );
}

// False when the codes tell that the book is another Volume.
function canBe(volume: VolumeToMatch, book: SshyBook) {
  const code = codeOf(volume.label);
  if (code === null || book.code === '') return true;
  const other = codeOf(book.code);
  return other !== null && holdsCode(other, code);
}

export function overlap(a: Years, b: Years) {
  return a.from <= b.to && b.from <= a.to;
}

function covers(a: Years, b: Years) {
  return a.from <= b.from && b.to <= a.to;
}

export function sameYears(a: Years, b: Years) {
  return a.from === b.from && a.to === b.to;
}

// Photographs of the original book, not of a film: "AP", "AP_I".
export function isFromOriginal(book: SshyBook) {
  return /^AP(?![A-Za-z])/u.test(book.film);
}

// SSHY keeps the film of a book also after it photographs the original book.
function isReplacedFilm(book: SshyBook, among: SshyBook[]) {
  return (
    !isFromOriginal(book) &&
    among.some(
      (other) =>
        isFromOriginal(other) &&
        other.kind === book.kind &&
        other.years !== null &&
        covers(other.years, book.years!)
    )
  );
}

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
export function kindsOf(volume: Pick<VolumeToMatch, 'label'>) {
  const label = folded(volume.label);
  return KINDS.flatMap(([kind, words]) => (words.test(label) ? [kind] : []));
}

// A rippikirja and a lastenkirja can have the same code at SSHY. They are two
// Volumes in Astia.
function isOtherMainBook(volume: VolumeToMatch, book: SshyBook) {
  const main = ['rippikirja', 'lastenkirja'];
  const kinds = kindsOf(volume).filter((kind) => main.includes(kind));
  return (
    kinds.length > 0 && main.includes(book.kind) && !kinds.includes(book.kind)
  );
}

export type VolumeToMatch = Pick<
  Volume,
  'id' | 'label' | 'years' | 'digitized'
>;

// One Volume can be many books at SSHY, for example the baptisms, marriages and
// burials of one code.
function byCode(volume: VolumeToMatch, books: SshyBook[]) {
  const code = codeOf(volume.label);
  const { years } = volume;
  if (code === null || years === null) return [];
  const same = books.filter((b) => {
    const other = codeOf(b.code);
    return (
      other !== null &&
      sameCode(code, other) &&
      b.years !== null &&
      overlap(b.years, years) &&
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
  volume: VolumeToMatch,
  volumes: VolumeToMatch[],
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
  parts: VolumeToMatch[];
  books: SshyBook[];
}

// The groups of parts among `left`, the Volumes that no code matched. When Astia
// has Images of a part, the books can be that part, so there is no group.
function partedBooks(
  volumes: VolumeToMatch[],
  left: VolumeToMatch[],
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
export function matchBooks(volumes: VolumeToMatch[], books: SshyBook[]) {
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
