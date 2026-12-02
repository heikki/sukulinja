// Finds the Astia archive of a parish from the name in a reference ("Puumala",
// "Pieksamaki"), or from typed text. Astia lists its archives by first letter.
// The title of a parish archive is "… seurakunnan arkisto", with the name in
// the genitive ("Pieksämäen"). Thus a title matches by the length of the start
// that it shares with the name. The match ignores the spelling of ä and ö.

import type { Astia } from './astia';

// A found archive, with its id and its Astia title.
export interface FoundArchive {
  archiveId: string;
  title: string;
}

// The letters of the Astia archive lists.
const LETTERS = [
  ...['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm'],
  ...['n', 'o', 'p', 'q', 'r', 's', 't', 'u', 'v', 'w', 'x', 'y', 'z'],
  ...['å', 'ä', 'ö', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9']
];

// The minimum length of the shared start of a name and a found title. A shorter
// name must share all of itself. "Pieksämäki" and "Pieksämäen" share 7.
const MIN_SHARED = 4;

// The maximum number of found archives. Usually only a few match, but one or
// two typed letters would match hundreds.
const MAX_FOUND = 30;

const PARISH_ARCHIVE = /seurakunnan arkisto/iu;

// True when the title is the title of a parish archive.
export function isParishArchive(title: string) {
  return PARISH_ARCHIVE.test(title);
}

// Makes the text lower case, without the marks on ä, ö and å.
function fold(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
}

function shared(a: string, b: string) {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n += 1;
  return n;
}

// Removes the creator from "Puumalan seurakunnan arkisto ( Puumalan seurakunta
// )". The result is the own title of the archive.
function withoutCreator(title: string) {
  return title.replace(/\s*\(.*\)\s*$/u, '');
}

function byScoreThenTitle(
  a: { score: number; title: string },
  b: { score: number; title: string }
) {
  return b.score === a.score
    ? a.title.localeCompare(b.title, 'fi')
    : b.score - a.score;
}

// The parish archives with titles that start most like `name`. The best match
// is first.
export async function findParishArchives(
  astia: Astia,
  name: string
): Promise<FoundArchive[]> {
  const wanted = fold(name.trim());
  const first = wanted[0];
  if (first === undefined) return [];
  const letters = LETTERS.filter((l) => fold(l) === first);
  const listed = (
    await Promise.all(letters.map(async (l) => await astia.archivesByLetter(l)))
  ).flat();
  const least = Math.min(wanted.length, MIN_SHARED);
  return listed
    .filter((a) => isParishArchive(a.title))
    .map((a) => {
      const title = withoutCreator(a.title);
      return { archiveId: a.id, title, score: shared(wanted, fold(title)) };
    })
    .filter((a) => a.score >= least)
    .sort(byScoreThenTitle)
    .slice(0, MAX_FOUND)
    .map(({ archiveId, title }) => ({ archiveId, title }));
}
