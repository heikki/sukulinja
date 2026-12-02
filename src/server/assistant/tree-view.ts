// The dataset as the read operations of the assistant see it: all people by id.
// The people that may be living are left out (ADR-0025). The exception is the
// person on screen, because the question is about that person. When the user
// chose in Settings to include the living, no one is left out.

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

// The screen at the time of the question: the selected person and all people on
// the chart. It also tells if the living are included.
export interface OnScreen {
  personId: number | null;
  onChart?: number[];
  living?: boolean;
}

// The assistant can also read the other datasets of the install. `list` gives
// their names. `open` gives the services of one dataset by slug, or null.
export interface OtherDatasets {
  list: () => Promise<Array<{ slug: string; name: string }>>;
  open: (slug: string) => DatasetServices | null;
}

export const NO_OTHERS: OtherDatasets = {
  list: async () => await Promise.resolve([]),
  open: () => null
};

// The text in the place of a person that is left out.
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

  // True when the person is left out. They may be living, they are not on
  // screen, and the living are not included.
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

  // The reason that a change on the person cannot be proposed. They are not in
  // the tree, or they are left out, and the assistant also does not write about
  // such people. The result is null when the change is possible.
  function unwritable(id: number) {
    if (!persons.has(id)) return 'No such person.';
    return hidden(id) ? `This is ${LEFT_OUT}.` : null;
  }

  // The name of the person, for the user.
  function nameOfId(id: number) {
    const p = persons.get(id);
    return p === undefined ? `person ${id}` : nameOf(p);
  }

  // Another dataset as the assistant sees it, or null. No one is on screen
  // there. The living are left out there, as here.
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
  // The other datasets of the install, and one of them as a TreeView.
  others: OtherDatasets['list'];
  elsewhere: (slug: string) => TreeView | null;
  hidden: (id: number) => boolean;
  ref: (id: number) => PersonRef | string;
  unwritable: (id: number) => string | null;
  nameOf: (id: number) => string;
}
