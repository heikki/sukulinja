import { computed, signal } from '@lit-labs/signals';

import type { CitationRow, Link, UnlinkedResolution } from '@/common/types';

import type { Readable } from './selected';
import type { Source, SourceGroup } from './sources';

// A church-book source in the Scan viewer, on one Link of its reference. With
// no Link, the viewer opens for a search through the Volumes of its parish.
// `unlinked` gives the reason for no Link.
export type LinkOpen =
  | { citation: CitationRow; link: Link }
  | { citation: CitationRow; link: null; unlinked: UnlinkedResolution };

// An Image of a Volume in the Scan viewer with no source, as a Reminder of an
// Image opens it.
export interface ImageOpen {
  volumeId: string;
  volume: string;
  image: number;
}

// The open of the source in the Scan viewer: its Link, else the Volumes of its
// parish for a search. The result is null when it has neither.
export function viewerOpening({ citation, status }: Source): LinkOpen | null {
  const link = status?.link ?? null;
  if (link !== null) return { citation, link };
  const unlinked = status?.browse ?? null;
  return unlinked === null ? null : { citation, link: null, unlinked };
}

// The source with a Link before or after the Citation, in the order of the
// panel. The result is null at either end, or when the Citation is not in the
// list.
export function linkedBeside(
  groups: SourceGroup[],
  citationId: number,
  by: 1 | -1
): LinkOpen | null {
  const linked = groups.flatMap((g) =>
    g.sources.flatMap(({ citation, status }) => {
      const link = status?.link ?? null;
      return link === null ? [] : [{ citation, link }];
    })
  );
  const at = linked.findIndex((l) => l.citation.id === citationId);
  return (at < 0 ? undefined : linked[at + by]) ?? null;
}

// The open that Sources scrolls to: the shown source, unless it opened quietly
// or the viewer moved away from its Link. Each open is a new object, so a new
// open of the same source scrolls Sources to it again.
export function revealingOf(
  source: Readable<LinkOpen | null>,
  away: Readable<boolean>
) {
  // The open with `reveal: false`, if it is the shown open.
  const quiet = signal<LinkOpen | null>(null);
  const revealing = computed(() => {
    const shown = source.get();
    if (shown === null || away.get() || shown === quiet.get()) return null;
    return shown;
  });
  return {
    revealing,
    // Gets each open when it shows.
    opened(at: LinkOpen, reveal: boolean) {
      quiet.set(reveal ? null : at);
    }
  };
}
