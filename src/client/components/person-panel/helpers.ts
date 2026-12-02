import { volumeTitle } from '@/client/link-labels';
import type { LinkStatus } from '@/client/state';
import { BOOK_NAMES } from '@/common/books';
import { factKindLabel, factShown } from '@/common/facts';
import type { CitationRow, FactRow } from '@/common/types';

export function factLabel(fact: FactRow) {
  return factKindLabel(fact.tag);
}

// The Fact in words. A marriage names the spouse. An event with no other data
// shows as a dash.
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

// A cookie keeps it, for the reason in appearance.ts. The origin of the app
// changes at each launch, and the scope of a cookie is only the host.
const WIDTH_COOKIE = 'sl-details-width';
const OPEN_COOKIE = 'sl-details-open';
const SECTIONS_COOKIE = 'sl-details-sections';
const DEFAULT_WIDTH_PX = 380;
const YEAR_S = 365 * 24 * 60 * 60;

export function detailsWidth() {
  const prefix = `${WIDTH_COOKIE}=`;
  const raw = document.cookie
    .split('; ')
    .find((c) => c.startsWith(prefix))
    ?.slice(prefix.length);
  const w = Number(raw);
  return raw === undefined || !Number.isFinite(w) ? DEFAULT_WIDTH_PX : w;
}

export function setDetailsWidth(px: number) {
  document.cookie = `${WIDTH_COOKIE}=${Math.round(px)}; path=/; max-age=${YEAR_S}; samesite=lax`;
}

// The sections of the panel that were open at the last visit, so they open
// again. At first, none is open.
export function sectionsOpened() {
  const prefix = `${SECTIONS_COOKIE}=`;
  const raw = document.cookie
    .split('; ')
    .find((c) => c.startsWith(prefix))
    ?.slice(prefix.length);
  const on = new Set(raw?.split('.') ?? []);
  return {
    family: on.has('family'),
    facts: on.has('facts'),
    photos: on.has('photos'),
    sources: on.has('sources')
  };
}

export function setSectionsOpened(opened: Record<string, boolean>) {
  const on = Object.keys(opened).filter((k) => opened[k] === true);
  document.cookie = `${SECTIONS_COOKIE}=${on.join('.')}; path=/; max-age=${YEAR_S}; samesite=lax`;
}

// True when the details dock was open at the last visit, so it opens again.
export function detailsOpen() {
  return document.cookie.split('; ').includes(`${OPEN_COOKIE}=on`);
}

export function setDetailsOpen(open: boolean) {
  document.cookie = open
    ? `${OPEN_COOKIE}=on; path=/; max-age=${YEAR_S}; samesite=lax`
    : `${OPEN_COOKIE}=; path=/; max-age=0; samesite=lax`;
}

// A source that cites an Astia Image directly, such as a source from the app.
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

// Under its archive, a Church-book reference uses its linked Volume as its
// name, as Astia names it without its code: "Pää- ja rippikirjat (1783-1790)".
// A Citation of an Image does the same, and its text unfolds below. A reference
// that the books of the archive do not have uses its Book.
export function titleText(c: CitationRow, status: LinkStatus | null) {
  const link = status?.link ?? null;
  if (link !== null) return volumeTitle(link.volume);
  const kind = c.cited?.kind ?? null;
  if ((status?.browse ?? null) === null || kind === null) return headingOf(c);
  return BOOK_NAMES[kind];
}
