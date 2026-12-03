import type { StageBox } from '@/client/shared/components/box-stage/boxes';
import type { VolumeCitation } from '@/common/types';

import { entriesOn } from './citations';

// Only the Box of the current citation is highlighted. The others show on hover
// of their row, or always when `shown` has their key (the new finds of a Vision
// Match batch). The current Box is faint while it waits for its discard.
export function entryBoxes(
  rows: VolumeCitation[],
  image: number,
  {
    current,
    discarding,
    shown = new Set()
  }: { current: number | null; discarding: boolean; shown?: Set<string> }
): StageBox[] {
  return entriesOn(rows, image).map((e) => {
    const marked = e.rows.some((r) => r.citation.id === current);
    return {
      key: e.key,
      box: e.box,
      marked,
      faint: marked && discarding,
      shown: shown.has(e.key)
    };
  });
}

export function entryRow(rows: VolumeCitation[], image: number, key: string) {
  return entriesOn(rows, image).find((e) => e.key === key)?.rows[0] ?? null;
}
