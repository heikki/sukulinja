// This module finds the parish of an archive in the list of parishes at SSHY. The
// spellings of the archive tell the parish first, and then its title. When the
// module is not sure, it finds nothing.

import { folded } from '@/server/common/text';

import type { SshyParish } from './pages';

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
