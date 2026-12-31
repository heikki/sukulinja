import { volumeTitle } from '@/client/common/data/link-labels';
import type { LinkStatus } from '@/client/common/state';
import { BOOK_NAMES } from '@/shared/books';
import { factKindLabel, factShown } from '@/shared/facts';
import type { CitationRow, FactRow, Link } from '@/shared/types';

export function factLabel(fact: FactRow) {
  return factKindLabel(fact.tag);
}

// A marriage names the spouse. An event with no other data shows as a dash.
export function factText(fact: FactRow) {
  const parts = [factShown(fact)];
  if (fact.spouse !== null) parts.push(`with ${fact.spouse}`);
  const said = parts.filter((x) => x !== null);
  return said.length === 0 ? '—' : said.join(' · ');
}

// The Citations of the person that support the Fact, in the order of their
// sources (ADR-0022).
export function sourcesOf<S extends { citation: CitationRow }>(
  fact: FactRow,
  sources: S[]
) {
  return sources.filter((s) => s.citation.supports.includes(fact.id));
}

// It is a church book with no Church-book reference.
function citesImage(c: CitationRow) {
  return c.churchBook && c.cited === null;
}

// A Church-book reference is its own name. A Citation of an Image uses its
// source as its name, and its text unfolds below. Other sources use their
// title, or else their text.
export function headingOf(c: CitationRow) {
  if (citesImage(c)) return c.source ?? 'Source';
  return c.reference ?? c.source ?? c.text ?? c.page ?? 'Source';
}

// True when a search in Astia for the archive of the parish of a Church-book
// reference is possible. Its parish must be readable, with no known archive. It
// is false for other sources and for unresolved sources.
export function findsArchive(c: CitationRow, status: LinkStatus | null) {
  if ((c.cited?.parish ?? null) === null) return false;
  return status?.unlinked === 'no-archive';
}

// A Volume with Images from SSHY also names that site.
function linkTitle({ volume, sshy }: Link) {
  const title = volumeTitle(volume);
  return sshy === true ? `${title} · SSHY` : title;
}

// Under its archive, a Church-book reference uses its linked Volume as its
// name, as Astia names it without its code: "Pää- ja rippikirjat (1783-1790)".
// A Citation of an Image does the same, and its text unfolds below. A reference
// that the books of the archive do not have uses its Book.
export function titleText(c: CitationRow, status: LinkStatus | null) {
  const link = status?.link ?? null;
  if (link !== null) return linkTitle(link);
  const kind = c.cited?.kind ?? null;
  if ((status?.browse ?? null) === null || kind === null) return headingOf(c);
  return BOOK_NAMES[kind];
}
