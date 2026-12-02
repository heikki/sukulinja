import type { PersonRow } from '@/common/types';

// The minimum length of a query for a match.
const MIN_LEN = 2;

// The people with the query in their name (given names, then surname), in any
// case. It gives at most `max` of them, in the given order. A query that is too
// short gives none.
export function matchPersons(
  persons: Iterable<PersonRow>,
  query: string,
  max: number
) {
  const q = query.trim().toLowerCase();
  if (q.length < MIN_LEN) return [];
  const out: PersonRow[] = [];
  for (const p of persons) {
    const key = `${p.given ?? ''} ${p.surname ?? ''}`.toLowerCase();
    if (key.includes(q)) {
      out.push(p);
      if (out.length >= max) break;
    }
  }
  return out;
}

// The words of a name, in lower case.
function wordsOf(text: string) {
  return text
    .toLowerCase()
    .split(/\s+/u)
    .filter((w) => w !== '');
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
    const words = wordsOf(`${p.given ?? ''} ${p.surname ?? ''}`);
    if (typed.every((t) => words.some((w) => w.startsWith(t)))) {
      out.push(p);
      if (out.length >= max) break;
    }
  }
  return out;
}
