// Takes out of this dataset what the other dataset does not have: each person
// with no twin, and each place in a family that the twin does not have there.
// The rules of the app refuse a step that cuts the tree. Such a step waits
// until the steps around it go. The steps that stay refused are in the report.

import type { FamilyData } from './read';
import { readTree } from './read';
import { nameOf } from './run';
import type { Run } from './run';

interface Place {
  id: number;
  parent: boolean;
}

function placesIn(g: FamilyData): Place[] {
  return [
    ...[g.husband, g.wife].flatMap((id) =>
      id === null ? [] : [{ id, parent: true }]
    ),
    ...g.children.map((id) => ({ id, parent: false }))
  ];
}

// Deletes each person with no twin. The result is true when one went.
function removePeople(
  run: Run,
  backPersons: Map<number, number>,
  refused: string[]
) {
  let went = false;
  for (const p of readTree(run.db).persons.values()) {
    if (backPersons.has(p.id)) continue;
    const answer = run.deletion.remove(p.id);
    if (answer !== null && 'rejected' in answer) {
      refused.push(`${nameOf(p)}: ${answer.rejected}`);
      continue;
    }
    run.report.removed.push(nameOf(p));
    went = true;
  }
  return went;
}

// One round. The result is the refused steps, and true when a step went.
function leaveOnce(run: Run) {
  const { there, twins, report } = run;
  const backPersons = new Map([...twins.persons].map(([t, h]) => [h, t]));
  const backFamilies = new Map([...twins.families].map(([t, h]) => [h, t]));
  const refused: string[] = [];
  let went = removePeople(run, backPersons, refused);
  const now = readTree(run.db);
  // A place stays when the family has a twin there with the twin of the person
  // in the same place.
  function stays(g: FamilyData, m: Place, t: number) {
    const f = there.families.get(backFamilies.get(g.id) ?? -1);
    if (f === undefined) return false;
    if (m.parent) return f.husband === t || f.wife === t;
    return f.children.includes(t);
  }
  for (const g of now.families.values()) {
    for (const m of placesIn(g)) {
      const t = backPersons.get(m.id);
      if (t === undefined || stays(g, m, t)) continue;
      const answer = run.unlinking.unlink(m.id, g.id);
      if (answer === null) continue;
      if ('rejected' in answer) {
        refused.push(`${nameOf(now.persons.get(m.id)!)}: ${answer.rejected}`);
        continue;
      }
      report.links += 1;
      went = true;
    }
  }
  return { refused, went };
}

export function leaveOut(run: Run) {
  for (;;) {
    const { refused, went } = leaveOnce(run);
    if (!went) {
      run.report.skipped.push(...refused);
      return;
    }
  }
}
