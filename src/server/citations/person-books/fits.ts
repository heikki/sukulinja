// The Volumes that can hold an Expected entry. They are of its kind of Book and
// cover its years. They are in the parishes of its places, else in the other
// parishes of the person.

import type { ExpectedEntry, SuggestedVolume, Years } from '@/common/types';

import type { Volume } from '../astia/astia';

// The parish archives to search for an Expected entry. First come the archives
// of the places of its own Facts (`near`), then the other archives of the
// person.
export interface WhereToLook {
  near: string[];
  others: string[];
}

function overlaps(a: Years, b: Years) {
  return a.from <= b.to && b.from <= a.to;
}

// True when the Volume holds one of the years. When its span has gaps, the
// function uses its ranges.
export function covers(volume: Volume, years: Years) {
  if (volume.years === null) return false;
  const ranges = volume.parts.length > 0 ? volume.parts : [volume.years];
  return ranges.some((r) => overlaps(r, years));
}

// The archives to search: the near archives, else the other archives of the
// person. A search for a life or a childhood uses both, because people moved.
export function archivesFor(expected: ExpectedEntry, where: WhereToLook) {
  const others = where.others.filter((a) => !where.near.includes(a));
  const roams = expected.of === 'life' || expected.of === 'childhood';
  const near = where.near.map((archiveId) => ({ archiveId, near: true }));
  const far = others.map((archiveId) => ({ archiveId, near: false }));
  if (near.length === 0) return far;
  return roams ? [...near, ...far] : near;
}

// The digitized Volumes of the archive that are of the kind of the Expected
// entry and cover its years, in the order of years.
export function fitting(
  expected: ExpectedEntry,
  volumes: Volume[],
  archive: { archiveId: string; title: string; parish: string; near: boolean }
): SuggestedVolume[] {
  return volumes
    .filter(
      (v) =>
        v.digitized && v.kind === expected.kind && covers(v, expected.years)
    )
    .toSorted((a, b) => (a.years?.from ?? 0) - (b.years?.from ?? 0))
    .map((v) => ({
      id: v.id,
      label: v.label,
      years: v.years,
      archiveId: archive.archiveId,
      archive: archive.title,
      parish: archive.parish,
      near: archive.near
    }));
}
