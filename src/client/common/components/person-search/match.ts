import type { PersonRow } from '@/shared/types';

const MIN_LEN = 2;

function wordsOf(text: string) {
  return text
    .toLowerCase()
    .split(/\s+/u)
    .filter((w) => w !== '');
}

function nameWordsOf(p: PersonRow) {
  return wordsOf(`${p.given ?? ''} ${p.surname ?? ''}`);
}

function eachStartsAWord(typed: readonly string[], words: readonly string[]) {
  return typed.every((t) => words.some((w) => w.startsWith(t)));
}

// The people with each typed word in their name, in any case and any order. So
// "Toivo Mann" finds Toivo Armas Manninen. A person comes first when each typed
// word starts a word of their name. So Manninen comes before Hermanni. Else the
// people keep the given order. It gives at most `max` of them. A query that is
// too short gives none.
export function matchPersons(
  persons: Iterable<PersonRow>,
  query: string,
  max: number
) {
  if (query.trim().length < MIN_LEN) return [];
  const typed = wordsOf(query);
  const starting: PersonRow[] = [];
  const holding: PersonRow[] = [];
  for (const p of persons) {
    const words = nameWordsOf(p);
    if (eachStartsAWord(typed, words)) {
      starting.push(p);
      if (starting.length >= max) break;
    } else if (typed.every((t) => words.some((w) => w.includes(t)))) {
      holding.push(p);
    }
  }
  return [...starting, ...holding].slice(0, max);
}

// The people with a name similar to the typed name of a new person. Each typed
// word starts a word of their name. So "Anne" finds Anne and Marie Anne, but
// not Jeanne. It gives at most `max`, in the given order. It gives none until
// the name is long enough.
export function alikePersons(
  persons: Iterable<PersonRow>,
  name: string,
  max: number
) {
  const typed = wordsOf(name);
  if (typed.join('').length < MIN_LEN) return [];
  const out: PersonRow[] = [];
  for (const p of persons) {
    if (eachStartsAWord(typed, nameWordsOf(p))) {
      out.push(p);
      if (out.length >= max) break;
    }
  }
  return out;
}
