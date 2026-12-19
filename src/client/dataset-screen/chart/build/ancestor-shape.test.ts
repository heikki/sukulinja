import { describe, expect, test } from 'bun:test';

import { fake } from '@test/fake';

import { dims } from '@/client/dataset-screen/chart/renderer';
import type { FamilyRow, PersonRow } from '@/shared/types/tree';

import { buildChart } from './index';
import type { LayoutIndices } from './indices';

// A pedigree in Sosa numbers: person n has the father 2n and the mother
// 2n + 1, when the set holds them. Root is 1.
function pedigree(ids: readonly number[], levels = 5): LayoutIndices {
  const present = new Set(ids);
  const persons = new Map<number, PersonRow>();
  const parentFamByPerson = new Map<number, FamilyRow>();
  const spouseFamsByPerson = new Map<number, FamilyRow[]>();
  for (const id of present) {
    const sex = id === 1 || id % 2 === 0 ? 'M' : 'F';
    persons.set(id, fake<PersonRow>({ id, sex }));
  }
  function inSet(id: number) {
    return present.has(id) ? id : null;
  }
  for (const id of present) {
    const husband = inSet(2 * id);
    const wife = inSet(2 * id + 1);
    if (husband === null && wife === null) continue;
    const fam = {
      id: 1000 + id,
      husband_id: husband,
      wife_id: wife,
      child_ids: [id]
    };
    parentFamByPerson.set(id, fam);
    for (const s of [husband, wife]) {
      if (s !== null) spouseFamsByPerson.set(s, [fam]);
    }
  }
  return { persons, parentFamByPerson, spouseFamsByPerson, levels };
}

function boxesOf(ix: LayoutIndices) {
  return buildChart(1, ix, dims)!.boxes;
}

// closest gives the smallest room between two boxes on one row, less the
// Couple gap. Two sides of a family can come as near as the two cards of a
// Couple. So a value below 0 means a clash.
function closest(ix: LayoutIndices) {
  const rows = new Map<number, Array<{ id: number; x: number }>>();
  for (const b of boxesOf(ix)) {
    const row = rows.get(b.pos.y) ?? [];
    row.push({ id: b.personId, x: b.pos.x });
    rows.set(b.pos.y, row);
  }
  let min = Infinity;
  for (const row of rows.values()) {
    row.sort((a, b) => a.x - b.x);
    for (let i = 1; i < row.length; i += 1) {
      const a = row[i - 1]!;
      const b = row[i]!;
      min = Math.min(min, b.x - a.x - dims.boxW - dims.coupleGap);
    }
  }
  return min;
}

// A small generator with a fixed seed, so each run tests the same trees.
function random(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

describe('the pyramids of the ancestors', () => {
  test('a full pedigree has no boxes over each other', () => {
    const ids = Array.from({ length: 63 }, (_, i) => i + 1);
    expect(closest(pedigree(ids))).toBeGreaterThanOrEqual(-0.01);
  });

  test('a random pedigree has no boxes over each other', () => {
    const next = random(7);
    for (let tree = 0; tree < 200; tree += 1) {
      const ids = [1];
      for (let n = 2; n < 64; n += 1) {
        if (ids.includes(Math.floor(n / 2)) && next() < 0.7) ids.push(n);
      }
      expect(closest(pedigree(ids))).toBeGreaterThanOrEqual(-0.01);
    }
  });

  test('a lone parent stands straight over the wife', () => {
    // The father 2 has both parents. The mother 3 has only her father 6.
    const ix = pedigree([1, 2, 3, 4, 5, 6]);
    const x = new Map(boxesOf(ix).map((b) => [b.personId, b.pos.x]));
    expect(x.get(6)).toBeCloseTo(x.get(3)!);
    expect(x.get(5)).toBeCloseTo(x.get(2)!);
  });

  test('the two sides of a Couple never mix', () => {
    const next = random(11);
    for (let tree = 0; tree < 200; tree += 1) {
      const ids = [1];
      for (let n = 2; n < 64; n += 1) {
        if (ids.includes(Math.floor(n / 2)) && next() < 0.7) ids.push(n);
      }
      const x = new Map(
        boxesOf(pedigree(ids)).map((b) => [b.personId, b.pos.x])
      );
      function above(n: number): number[] {
        return x.has(n) ? [n, ...above(2 * n), ...above(2 * n + 1)] : [];
      }
      for (const n of ids) {
        const father = 2 * n;
        const mother = 2 * n + 1;
        const left = [...above(2 * father), ...above(2 * father + 1)];
        const right = [...above(2 * mother), ...above(2 * mother + 1)];
        if (left.length === 0 || right.length === 0) continue;
        const tie = (x.get(father)! + x.get(mother)!) / 2;
        for (const id of left) {
          expect(x.get(id)! + dims.boxW / 2).toBeLessThan(tie);
        }
        for (const id of right) {
          expect(x.get(id)! - dims.boxW / 2).toBeGreaterThan(tie);
        }
      }
    }
  });

  test('a deep line on one side and one Couple on the other stay close', () => {
    // The father 2 has a line of four generations. The mother 3 has only her
    // parents 6 and 7.
    const ix = pedigree([1, 2, 3, 4, 5, 6, 7, 8, 9, 16, 17, 32]);
    const x = new Map(boxesOf(ix).map((b) => [b.personId, b.pos.x]));
    // The Couple 4 + 5 and the Couple 6 + 7 stand side by side, with the
    // same gap as the two cards of a Couple.
    expect(x.get(6)! - x.get(5)!).toBeCloseTo(dims.boxW + dims.coupleGap);
    // The line over 4 stacks in its column.
    for (const id of [8, 16, 32]) expect(x.get(id)).toBe(x.get(4));
  });
});
