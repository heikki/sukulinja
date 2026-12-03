import type { Box, Link, LinkResolution } from '@/shared/types';

// Image numbers go from 1 to count. Before the count is known, only the lower
// limit 1 applies.
export function clampImage(n: number, count: number | null) {
  const high = count ?? Infinity;
  return Math.min(Math.max(1, Math.round(n)), Math.max(1, high));
}

export function imageOf(link: Link) {
  return 'image' in link ? link.image : null;
}

export function boxOn(
  at: { volumeId: string; image?: number; box?: Box },
  on: { volumeId: string; image: number }
) {
  const here = at.volumeId === on.volumeId && at.image === on.image;
  return here ? (at.box ?? null) : null;
}

export function fileIdOf(url: string | undefined) {
  return url === undefined
    ? null
    : (/[?&]fileId=(?<id>[^&]+)/.exec(url)?.groups?.id ?? null);
}

export function placedIn(resolved: LinkResolution, volumeId: string) {
  const links = 'links' in resolved ? resolved.links : [];
  return links.find((l) => l.volumeId === volumeId) ?? null;
}
