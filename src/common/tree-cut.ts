// Checks whether a change cuts the tree in two. The changes are: a person
// leaves a family, a person leaves the tree, or a person moves to another
// family. A cut means that a person loses the connection, through families, to
// the people that were connected before. The check uses the families as the
// change would leave them. A part that had no connection before does not count.
// Only the cut that the change itself makes counts (add-people spec, Decisions:
// Nothing cuts the tree in two). The check uses only the families. Thus the
// card menu and the server get the same result.

import type { FamilyRow } from './types';

// The target of a move: a family that exists, or a new family with `personId`
// as its other parent.
export type MoveTarget = { familyId: number } | { personId: number };

// The members of the family: its parents, then its children.
export function membersOf(f: FamilyRow) {
  return [f.husband_id, f.wife_id, ...f.child_ids].filter((id) => id !== null);
}

// The families without the person in the family `from`. When `from` is null,
// the person leaves every family.
function without(
  families: readonly FamilyRow[],
  personId: number,
  from: number | null
) {
  return families.map((f) => {
    if (from !== null && f.id !== from) return f;
    return {
      ...f,
      husband_id: f.husband_id === personId ? null : f.husband_id,
      wife_id: f.wife_id === personId ? null : f.wife_id,
      child_ids: f.child_ids.filter((id) => id !== personId)
    };
  });
}

// True when the first person in `ends` reaches everyone in `ends` through
// families.
function joined(families: readonly FamilyRow[], ends: number[]) {
  const byPerson = new Map<number, FamilyRow[]>();
  for (const f of families) {
    for (const id of membersOf(f)) {
      byPerson.set(id, [...(byPerson.get(id) ?? []), f]);
    }
  }
  const seen = new Set<number>(ends.slice(0, 1));
  const queue = [...seen];
  for (let at = queue.shift(); at !== undefined; at = queue.shift()) {
    for (const f of byPerson.get(at) ?? []) {
      for (const id of membersOf(f)) {
        if (seen.has(id)) continue;
        seen.add(id);
        queue.push(id);
      }
    }
  }
  return ends.every((id) => seen.has(id));
}

// The other members of the family `from`, without the person.
function othersIn(
  families: readonly FamilyRow[],
  personId: number,
  from: number
) {
  const family = families.find((f) => f.id === from);
  return family === undefined
    ? []
    : membersOf(family).filter((id) => id !== personId);
}

// True when the removal of the person from the family cuts the tree in two. The
// person must stay connected to the other members. When the person is the only
// member, the family goes, and no one is cut off.
export function unlinkCuts(
  families: readonly FamilyRow[],
  personId: number,
  familyId: number
) {
  const others = othersIn(families, personId, familyId);
  if (others.length === 0) return false;
  return !joined(without(families, personId, familyId), [personId, ...others]);
}

// True when the delete of the person cuts the tree in two. The people in the
// families of the person must stay connected to each other without the person.
export function deleteCuts(families: readonly FamilyRow[], personId: number) {
  const ends = new Set<number>();
  for (const f of families) {
    const members = membersOf(f);
    if (!members.includes(personId)) continue;
    for (const id of members) if (id !== personId) ends.add(id);
  }
  if (ends.size < 2) return false;
  return !joined(without(families, personId, null), [...ends]);
}

// True when a move of the person from the family `from` to `to` cuts the tree
// in two. The person can be a child or a parent. The person, the members of
// `from` and the members of `to` must stay connected.
export function moveCuts(
  families: readonly FamilyRow[],
  personId: number,
  from: number,
  to: MoveTarget
) {
  const others = othersIn(families, personId, from);
  const after = without(families, personId, from);
  const joining =
    'personId' in to
      ? [to.personId]
      : othersIn(families, personId, to.familyId);
  // The new family connects them as if the person was in it already.
  const bridge: FamilyRow = {
    id: -1,
    husband_id: personId,
    wife_id: null,
    child_ids: joining
  };
  return !joined([...after, bridge], [personId, ...others, ...joining]);
}

// The descendants of the person: the children and their descendants, through
// every family where the person is a parent.
export function descendantsOf(
  families: readonly FamilyRow[],
  personId: number
) {
  const found = new Set<number>();
  const queue = [personId];
  for (let at = queue.shift(); at !== undefined; at = queue.shift()) {
    for (const f of families) {
      if (f.husband_id !== at && f.wife_id !== at) continue;
      for (const child of f.child_ids) {
        if (found.has(child)) continue;
        found.add(child);
        queue.push(child);
      }
    }
  }
  return found;
}

// True when all the people are one tree through the families among them only. A
// dataset copied from these people would then have no person cut off from the
// rest.
export function together(families: readonly FamilyRow[], ids: number[]) {
  const within = new Set(ids);
  const among = families.map((f) => ({
    ...f,
    husband_id:
      f.husband_id !== null && within.has(f.husband_id) ? f.husband_id : null,
    wife_id: f.wife_id !== null && within.has(f.wife_id) ? f.wife_id : null,
    child_ids: f.child_ids.filter((id) => within.has(id))
  }));
  return joined(among, [...within]);
}
