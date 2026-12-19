import { describe, expect, test } from 'bun:test';

import { fake } from '@test/fake';

import { dims } from '@/client/dataset-screen/chart/renderer';
import type { FamilyRow, PersonRow } from '@/shared/types/tree';

import { buildChart } from './index';
import type { LayoutIndices } from './indices';

// A line of Couples with one shown child each (ADR-0049). Ids 1–14 give the
// sex in SEX. Families go from the top of the line down.
const SEX: Record<number, string> = {
  1: 'M',
  2: 'F',
  3: 'M',
  4: 'F',
  5: 'F',
  6: 'M',
  7: 'M',
  8: 'F',
  9: 'M',
  10: 'F',
  11: 'M',
  12: 'F',
  13: 'M',
  14: 'F'
};

function indices(fams: FamilyRow[], levels = 8): LayoutIndices {
  const persons = new Map<number, PersonRow>();
  for (const [id, sex] of Object.entries(SEX)) {
    persons.set(Number(id), fake<PersonRow>({ id: Number(id), sex }));
  }
  const parentFamByPerson = new Map<number, FamilyRow>();
  const spouseFamsByPerson = new Map<number, FamilyRow[]>();
  for (const f of fams) {
    for (const c of f.child_ids) parentFamByPerson.set(c, f);
    for (const s of [f.husband_id, f.wife_id]) {
      if (s === null) continue;
      spouseFamsByPerson.set(s, [...(spouseFamsByPerson.get(s) ?? []), f]);
    }
  }
  return { persons, parentFamByPerson, spouseFamsByPerson, levels };
}

function fam(
  id: number,
  husband: number | null,
  wife: number | null,
  kids: number[]
): FamilyRow {
  return { id, husband_id: husband, wife_id: wife, child_ids: kids };
}

function xsOf(rootId: number, ix: LayoutIndices) {
  const out = buildChart(rootId, ix, dims)!;
  const xs = new Map<number, number>();
  for (const b of out.boxes) xs.set(b.personId, b.pos.x);
  return xs;
}

// 1+2 → 3; 3+4 → 5 (a wife); 6+5 → 7; 7+8 → 9; 9+10 → 11; 11+12 → 13.
// 13 has the wife 14 and no kids.
const line = [
  fam(101, 1, 2, [3]),
  fam(102, 3, 4, [5]),
  fam(103, 6, 5, [7]),
  fam(104, 7, 8, [9]),
  fam(105, 9, 10, [11]),
  fam(106, 11, 12, [13]),
  fam(107, 13, 14, [])
];

describe('a line of descent with one shown child in each Couple', () => {
  test('the ancestors of Root stack over its Couple', () => {
    const xs = xsOf(13, indices(line));
    const husbandX = xs.get(13)!;
    // Each husband of the line is in the column of Root, and each wife in
    // the next column. The wife 5 of the line stands over the wife 8.
    for (const id of [11, 9, 7, 6, 3, 1]) expect(xs.get(id)).toBe(husbandX);
    const wifeX = xs.get(12)!;
    for (const id of [10, 8, 5, 4, 2]) expect(xs.get(id)).toBe(wifeX);
    expect(wifeX).toBeGreaterThan(husbandX);
  });

  test('the descendants of Root stack under its Couple', () => {
    const xs = xsOf(1, indices(line));
    const husbandX = xs.get(1)!;
    const wifeX = xs.get(2)!;
    for (const id of [3, 6, 7, 9, 11, 13]) expect(xs.get(id)).toBe(husbandX);
    for (const id of [4, 5, 8, 10, 12, 14]) expect(xs.get(id)).toBe(wifeX);
  });

  test('a lone child with no shown spouse stays under the Tie', () => {
    const fams = [fam(101, 1, 2, [3]), fam(102, 3, 4, [13])];
    const down = xsOf(3, indices(fams));
    expect(down.get(13)).toBe((down.get(3)! + down.get(4)!) / 2);
    const up = xsOf(13, indices(fams));
    expect(up.get(13)).toBe((up.get(3)! + up.get(4)!) / 2);
  });

  test('a Root with Siblings keeps its parents over the middle of the Bar', () => {
    const fams = [fam(101, 1, 2, [3, 14, 13])];
    const xs = xsOf(3, indices(fams));
    const mid = (xs.get(1)! + xs.get(2)!) / 2;
    expect(mid).toBe((xs.get(3)! + xs.get(13)!) / 2);
  });

  test('two kids under a Couple stay centred under the Tie', () => {
    const fams = [fam(101, 1, 2, [3, 13])];
    const xs = xsOf(1, indices(fams));
    const tieX = (xs.get(1)! + xs.get(2)!) / 2;
    expect((xs.get(3)! + xs.get(13)!) / 2).toBe(tieX);
  });

  test('a Sibling of Root shows its descendants', () => {
    const fams = [
      fam(101, 1, 2, [3, 6]),
      fam(102, 6, 5, [7]),
      fam(103, 7, 8, [9])
    ];
    const out = buildChart(3, indices(fams), dims)!;
    const ids = new Set(out.boxes.map((b) => b.personId));
    for (const id of [5, 7, 8, 9]) expect(ids.has(id)).toBe(true);
  });

  test('Cousins on shows the marriage and the kids of an Aunt', () => {
    // 1+2 → 3 (the father of Root 13) and 6 (an Aunt); 6+5 → 7 (a cousin).
    const fams = [
      fam(101, 1, 2, [3, 6]),
      fam(102, 3, 4, [13]),
      fam(103, 6, 5, [7])
    ];
    const off = new Set(
      buildChart(13, indices(fams), dims)!.boxes.map((b) => b.personId)
    );
    expect(off.has(5) || off.has(7)).toBe(false);
    const on = buildChart(13, { ...indices(fams), cousins: true }, dims)!;
    const rows = new Map(on.boxes.map((b) => [b.personId, b.pos]));
    expect(rows.get(7)!.y).toBe(rows.get(13)!.y);
    expect(rows.get(5)!.y).toBe(rows.get(6)!.y);
    // The cousin stays on the far side of the Aunt, clear of Root.
    expect(Math.abs(rows.get(7)!.x - rows.get(13)!.x)).toBeGreaterThan(
      dims.boxW
    );
  });
});
