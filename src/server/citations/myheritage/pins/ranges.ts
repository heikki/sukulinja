import type { Pins, RecordRange } from '../../volume-facts';

function covers(range: RecordRange, record: number) {
  return range.from <= record && record <= range.to;
}

export function contains(outer: RecordRange, inner: RecordRange) {
  return outer.from <= inner.from && inner.to <= outer.to;
}

// The new Record range of the Volume after a Record pin extends it. The result
// is null when a range of the Volume already holds the record. It is also null
// when the extension would reach into the range of another Volume. A Volume
// with no range starts one. The records of each Volume make one block with no
// gaps on its film. Thus the records with numbers between them are also in the
// Volume.
export function extendedRange(
  volumes: Pins['volumes'],
  volumeId: string,
  record: number
) {
  const own = volumes[volumeId]?.ranges ?? [];
  if (own.some((r) => covers(r, record))) return null;
  function distance(r: RecordRange) {
    return record < r.from ? r.from - record : record - r.to;
  }
  const nearest = own.toSorted((a, b) => distance(a) - distance(b))[0];
  const range =
    nearest === undefined
      ? { from: record, to: record }
      : {
          from: Math.min(nearest.from, record),
          to: Math.max(nearest.to, record)
        };
  const others = Object.entries(volumes)
    .filter(([id]) => id !== volumeId)
    .flatMap(([, v]) => v.ranges ?? []);
  const blocked = others.some((r) => r.from <= range.to && range.from <= r.to);
  return blocked ? null : range;
}
