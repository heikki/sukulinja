// Finds the differences between the people of an Entry and the tree (ADR-0037).
// The Entry pane uses this rule. The tree-quality check "An Entry names the
// people the tree gives it" will also use it. Thus the two cannot become
// different. The Entry tells the people that the book names. The tree tells the
// conclusions. The app corrects neither, because it cannot know which one is
// wrong.

import type { Named } from './entry-lock';

// The part of the tree that the rule reads.
export interface TreeOf {
  // True when the two people are the spouses of a family.
  couple: (a: number, b: number) => boolean;
  // The father and the mother of the person in the tree, or null.
  parents: (child: number) => { FATH: number | null; MOTH: number | null };
}

type ParentRole = 'FATH' | 'MOTH';

// - 'not-couple': the groom and the bride of a marriage are not a family.
// - 'other-parent': the father or the mother of a baptism is not the parent of
//   the child in the tree. `theirs` is the parent in the tree, or null.
// - 'unnamed-parent': the tree gives the child a parent, and the baptism does
//   not name that parent in that Role.
export type Difference =
  | { kind: 'not-couple'; groom: number; bride: number }
  | {
      kind: 'other-parent';
      role: ParentRole;
      child: number;
      theirs: number | null;
    }
  | { kind: 'unnamed-parent'; role: ParentRole; child: number; parent: number };

function inRole(named: Named, role: string) {
  const id = named.people.find((p) => p.role === role)?.personId;
  // A new person is not in the tree yet. The save makes the person as the Entry
  // says.
  return id === undefined || id < 0 ? undefined : id;
}

function baptismDifferences(named: Named, tree: TreeOf): Difference[] {
  const child = inRole(named, 'CHIL');
  if (child === undefined) return [];
  const theirs = tree.parents(child);
  return (['FATH', 'MOTH'] as const).flatMap((role): Difference[] => {
    const parent = inRole(named, role);
    const given = theirs[role];
    if (parent !== undefined) {
      return parent === given
        ? []
        : [{ kind: 'other-parent', role, child, theirs: given }];
    }
    return given === null ||
      named.people.some((p) => p.personId === given && p.role !== 'CHIL')
      ? []
      : [{ kind: 'unnamed-parent', role, child, parent: given }];
  });
}

// Each difference between the people of the Entry and the tree. There are none
// when the Entry agrees, or when its kind has no relations.
export function treeDifferences(named: Named, tree: TreeOf): Difference[] {
  if (named.event === 'CHR') return baptismDifferences(named, tree);
  if (named.event !== 'MARR') return [];
  const groom = inRole(named, 'HUSB');
  const bride = inRole(named, 'WIFE');
  if (groom === undefined || bride === undefined) return [];
  return tree.couple(groom, bride)
    ? []
    : [{ kind: 'not-couple', groom, bride }];
}

const PARENT = { FATH: 'father', MOTH: 'mother' } as const;

// The words of a difference in the Entry pane: "Matti and Kaisa aren't a couple
// in the tree", "The tree gives Juho another father".
export function differenceWords(
  d: Difference,
  nameOf: (personId: number) => string
) {
  switch (d.kind) {
    case 'not-couple':
      return `${nameOf(d.groom)} and ${nameOf(d.bride)} aren't a couple in the tree`;
    case 'other-parent':
      return d.theirs === null
        ? `The tree gives ${nameOf(d.child)} no ${PARENT[d.role]}`
        : `The tree gives ${nameOf(d.child)} another ${PARENT[d.role]}`;
    case 'unnamed-parent':
      return `The tree gives ${nameOf(d.child)} a ${PARENT[d.role]} the entry doesn't name`;
  }
}
