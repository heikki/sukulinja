import { linkLabel, unlinkedLabel } from '@/client/link-labels';
import type {
  CitationRow,
  Link,
  LinkResolution,
  Unlinked,
  UnlinkedResolution
} from '@/common/types';

// The short form of the Link of a church-book source: its certainty in the
// words of the Scan viewer, or the reason for no Link. An open of the source
// shows `link` in the Scan viewer, if any. Without a Link, `browse` is set when
// a search through the Volumes of its parish is possible. `unlinked` gives the
// reason for no Link, after it is known.
export interface LinkStatus {
  // Null for a Link placed by hand, which has no label.
  label: string | null;
  link: Link | null;
  browse: UnlinkedResolution | null;
  unlinked: Unlinked | null;
}

// Links come after the panel renders. Until then, the status is pending. A
// Split reference opens on its first candidate. When that candidate is an
// Estimate of only the Volume, the label counts the other candidates (+2).
export function linkStatus(
  resolution: LinkResolution | undefined,
  pending: boolean
): LinkStatus {
  if (resolution === undefined) {
    const label = pending ? 'Finding scan…' : 'Scan unavailable';
    return { label, link: null, browse: null, unlinked: null };
  }
  if ('unlinked' in resolution) {
    return {
      label: unlinkedLabel(resolution.unlinked),
      link: null,
      browse: resolution.archive === undefined ? null : resolution,
      unlinked: resolution.unlinked
    };
  }
  const { links } = resolution;
  const [first] = links;
  if (first === undefined) {
    return { label: 'No scan', link: null, browse: null, unlinked: null };
  }
  const others = links.length - 1;
  const counted =
    others > 0 &&
    first.precision === 'volume' &&
    first.certainty === 'estimated';
  return {
    label: counted ? `${linkLabel(first)} +${others}` : linkLabel(first),
    link: first,
    browse: null,
    unlinked: null
  };
}

// A source as the panel lists it. A church book has its link status, and any
// other source has none.
export interface Source {
  citation: CitationRow;
  status: LinkStatus | null;
}

// The sources under one heading: of an archive, of church books with no
// archive, or the others. `linked` is true when some of them link a Volume. The
// group has a name only when it has a church book.
export interface SourceGroup {
  label: string | null;
  sources: Source[];
  linked: boolean;
}

function firstLink(resolution: LinkResolution | undefined) {
  return resolution !== undefined && 'links' in resolution
    ? (resolution.links[0] ?? null)
    : null;
}

// The archive of the parish books of an Unlinked reference, after the search
// through them.
function unlinkedArchive(resolution: LinkResolution | undefined) {
  return resolution !== undefined && 'unlinked' in resolution
    ? (resolution.archive ?? null)
    : null;
}

// The heading of a source. It is the archive of its linked Volume (the first
// for a Split reference), or the archive where the search did not find it. Else
// it is the church books or the others.
function headingFor(c: CitationRow, links: Map<number, LinkResolution>) {
  if (!c.churchBook) return { label: 'Other', link: null };
  const resolution = links.get(c.id);
  const link = firstLink(resolution);
  const archive = link?.archive ?? unlinkedArchive(resolution);
  return { label: archive ?? 'Church books', link };
}

// The sources by archive, in the order of the server (church books by year, the
// others last). The references of a Volume are together, by page. The
// references that the books of an archive do not have come after them.
// `pending` is true while the Links still stream.
export function groupSources(
  citations: CitationRow[],
  links: Map<number, LinkResolution>,
  pending: boolean
) {
  const groups = new Map<string, SourceGroup>();
  const volumeOrder = new Map<string, number>();
  const placeOf = new Map<number, [number, number]>();
  for (const c of citations) {
    const { label, link } = headingFor(c, links);
    const group = groups.get(label) ?? { label, sources: [], linked: false };
    const status = c.churchBook ? linkStatus(links.get(c.id), pending) : null;
    group.sources.push({ citation: c, status });
    group.linked ||= link !== null;
    groups.set(label, group);
    if (link === null) continue;
    if (!volumeOrder.has(link.volumeId)) {
      volumeOrder.set(link.volumeId, volumeOrder.size);
    }
    placeOf.set(c.id, [volumeOrder.get(link.volumeId)!, c.citedPage ?? 0]);
  }
  function byPlace(a: Source, b: Source) {
    const [va, pa] = placeOf.get(a.citation.id) ?? [Infinity, 0];
    const [vb, pb] = placeOf.get(b.citation.id) ?? [Infinity, 0];
    return va === vb ? pa - pb : va - vb;
  }
  const named = citations.some((c) => c.churchBook);
  return [...groups.values()].map((g) => ({
    ...g,
    label: named ? g.label : null,
    sources: g.linked ? g.sources.toSorted(byPlace) : g.sources
  }));
}
