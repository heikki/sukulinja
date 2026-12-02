// The dataset as the assistant's read operations see it: everyone, by id,
// with who may be living left out (ADR-0025), except
// the person on screen, whom the question is about, unless the person
// chose in Settings to include the living.

import type { FamilyRow, PersonRow } from '@/common/types';

import type { DatasetServices } from '../datasets/services';
import { mayBeLiving } from './living';

// A person as the assistant names them.
export interface PersonRef {
  id: number;
  name: string;
  born: number | null;
  died: number | null;
}

// What's on screen when the question is asked: the person selected and
// everyone the chart draws; and whether the living are to be included.
export interface OnScreen {
  personId: number | null;
  onChart?: number[];
  living?: boolean;
}

// The assistant may read the install's other datasets too. `list` gives
// their names. `open` gives one's services by slug, or null for none.
export interface OtherDatasets {
  list: () => Promise<Array<{ slug: string; name: string }>>;
  open: (slug: string) => DatasetServices | null;
}

export const NO_OTHERS: OtherDatasets = {
  list: async () => await Promise.resolve([]),
  open: () => null
};

// Where someone left out stood.
export const LEFT_OUT = 'someone who may be living (left out)';

export function nameOf(p: Pick<PersonRow, 'given' | 'surname'>) {
  const name = [p.given, p.surname].filter((s) => s !== null).join(' ');
  return name === '' ? '(no name)' : name;
}

export function openTreeView(
  services: DatasetServices,
  onScreen: OnScreen,
  thisYear = new Date().getFullYear(),
  others = NO_OTHERS
): TreeView {
  const persons = new Map(services.tree.persons().map((p) => [p.id, p]));
  const families = services.tree.families();

  // Whether the person is left out: they may be living, aren't on
  // screen, and the living aren't included.
  function hidden(id: number) {
    const p = persons.get(id);
    if (p === undefined) return true;
    if (onScreen.living === true || id === onScreen.personId) return false;
    return mayBeLiving(p, thisYear);
  }

  function ref(id: number): PersonRef | string {
    const p = persons.get(id);
    if (p === undefined || hidden(id)) return LEFT_OUT;
    return {
      id,
      name: nameOf(p),
      born: p.birth_year,
      died: p.death_year
    };
  }

  // Why a change on the person can't be proposed: they aren't in the
  // tree, or they're left out, whom the assistant doesn't write about
  // either; null when it can.
  function unwritable(id: number) {
    if (!persons.has(id)) return 'No such person.';
    return hidden(id) ? `This is ${LEFT_OUT}.` : null;
  }

  // The person's name, for the person using the app.
  function nameOfId(id: number) {
    const p = persons.get(id);
    return p === undefined ? `person ${id}` : nameOf(p);
  }

  // This gives another dataset as the assistant sees it, or null. No one
  // is on screen there. The living are left out there as here.
  function elsewhere(slug: string): TreeView | null {
    const there = others.open(slug);
    if (there === null) return null;
    return openTreeView(
      there,
      { personId: null, living: onScreen.living },
      thisYear
    );
  }

  return {
    services,
    onScreen,
    others: others.list,
    elsewhere,
    persons,
    families,
    hidden,
    ref,
    unwritable,
    nameOf: nameOfId
  };
}

export interface TreeView {
  services: DatasetServices;
  onScreen: OnScreen;
  persons: Map<number, PersonRow>;
  families: FamilyRow[];
  // The install's other datasets, and one of them as a TreeView.
  others: OtherDatasets['list'];
  elsewhere: (slug: string) => TreeView | null;
  hidden: (id: number) => boolean;
  ref: (id: number) => PersonRef | string;
  unwritable: (id: number) => string | null;
  nameOf: (id: number) => string;
}
