import type { BookKind, CitationRow, Years } from './types';

// The Astia series name of each kind of church book.
export const BOOK_NAMES: Record<BookKind, string> = {
  rippi: 'Pää- ja rippikirjat',
  lasten: 'Lastenkirjat',
  kastetut: 'Syntyneiden ja kastettujen luettelot',
  vihityt: 'Vihittyjen luettelot',
  haudatut: 'Kuolleiden ja haudattujen luettelot'
};

// The kind of church book in a name. The name is the label of a Volume or the
// "Kirja" of a reference. The result is null for other names.
export function bookKind(name: string): BookKind | null {
  if (/lasten/i.test(name)) return 'lasten';
  if (/ripp|pääkirj|kirkonkirj|historiakirj/i.test(name)) return 'rippi';
  if (/synty|kastet/i.test(name)) return 'kastetut';
  if (/vihit|kuulut/i.test(name)) return 'vihityt';
  if (/kuoll|haudat/i.test(name)) return 'haudatut';
  return null;
}

// A cited church book with its series name, its years and the page: "Pää- ja
// rippikirjat 1790–1796 · p. 18". The label leaves out the parts that the
// reference does not give. The result is null when the reference gives none of
// them.
export function bookLabel(
  book: { kind: BookKind | null; years: Years | null },
  page: number | null
) {
  const { from, to } = book.years ?? { from: null, to: null };
  const years =
    from === null ? null : from === to ? `${from}` : `${from}–${to}`;
  const name = [book.kind === null ? null : BOOK_NAMES[book.kind], years]
    .filter((s) => s !== null)
    .join(' ');
  const parts = [name, page === null ? '' : `p.\u00a0${page}`];
  const named = parts.filter((s) => s !== '');
  return named.length === 0 ? null : named.join('\u00a0· ');
}

// The name of a Church-book reference in the lists. The name uses the Book and
// the page when the app can read them. Otherwise it is the reference as
// written.
export function referenceName(
  citation: Pick<CitationRow, 'cited' | 'citedPage' | 'reference' | 'entry'>
) {
  const { cited } = citation;
  const book = cited === null ? null : bookLabel(cited, citation.citedPage);
  return book ?? citation.reference ?? citation.entry;
}
