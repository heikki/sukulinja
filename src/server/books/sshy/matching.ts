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
