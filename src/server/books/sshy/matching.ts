// Finds the books at SSHY that are one Volume of Astia. Both sites give the
// archival code of a book ("I Ab:7"). A code is the same in many parishes, so
// the module first finds the parish of the archive at SSHY. When it is not
// sure, it finds nothing.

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

function sharedStart(a: string, b: string) {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n += 1;
  return n;
}

// The genitive changes only the last letters of a name: "Pieksämäki" and
// "Pieksämäen", "Joroinen" and "Joroisten".
const ENDING = 3;
const MIN_START = 4;

function isGenitiveOf(genitive: string, name: string) {
  const start = Math.max(MIN_START, name.length - ENDING);
  return (
    sharedStart(genitive, name) >= start &&
    genitive.length <= name.length + ENDING
  );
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
      namesOf(p).some((name) => isGenitiveOf(genitive, name))
    )
  );
}

const CODE = /^(?<series>[IVX]+ ?[A-Z][a-z]?) ?: ?(?<number>\d+[a-z]?)/u;

// The archival code at the start of the text, in one form. A range of codes
// ("I Aa:23-24") is more than one Volume, so it has no code here.
function codeOf(text: string) {
  const found = CODE.exec(text);
  if (found === null || /^-\d/u.test(text.slice(found[0].length))) return null;
  const { series, number } = found.groups!;
  return `${series!.replaceAll(' ', '')}:${number}`;
}

function overlap(a: Years, b: Years) {
  return a.from <= b.to && b.from <= a.to;
}

function covers(a: Years, b: Years) {
  return a.from <= b.from && b.to <= a.to;
}

// Photographs of the original book, not of a film.
const FROM_ORIGINAL = /^AP\b/u;

// SSHY keeps the film of a book also after it photographs the original book.
function isReplacedFilm(book: SshyBook, among: SshyBook[]) {
  return (
    !FROM_ORIGINAL.test(book.film) &&
    among.some(
      (other) =>
        FROM_ORIGINAL.test(other.film) &&
        other.kind === book.kind &&
        covers(other.years!, book.years!)
    )
  );
}

// The books of the parish that together are the Volume, in the order of SSHY.
// One Volume can be many books there, for example the baptisms, marriages and
// burials of one code.
export function booksOfVolume(
  volume: Pick<Volume, 'label' | 'years'>,
  books: SshyBook[]
) {
  const code = codeOf(volume.label);
  const { years } = volume;
  if (code === null || years === null) return [];
  const same = books.filter(
    (b) =>
      codeOf(b.code) === code && b.years !== null && overlap(b.years, years)
  );
  return same.filter((b) => !isReplacedFilm(b, same));
}
