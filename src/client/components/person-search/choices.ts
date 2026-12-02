import type { PersonRow } from '@/common/types';

import type { MenuItem } from '../context-menu';
import { householdsOf } from '../person-panel/family';
import type { FamilyIndices } from '../person-panel/family';
import { formatDates, formatName } from '../tree-view/renderer';

// A person that a viewer can pick for the target of its menu: a Citation of an
// entry or a Tag. The menu names them with their relation and their years,
// muted next to the name.
export interface PersonChoice {
  personId: number;
  label: string;
  muted: MenuItem['muted'];
}

// A person with their relation, if known, and their years.
export function choiceOf(p: PersonRow, relation: string | null): PersonChoice {
  const dates = formatDates(p);
  return {
    personId: p.id,
    label: formatName(p),
    muted: {
      before: relation === null ? undefined : `${relation} ·`,
      after: dates === '' ? undefined : `(${dates})`
    }
  };
}

// The Selected person, then their family as the person panel lists it: parents
// and siblings, then each spouse with their children. Each has their relation
// and their years, because names repeat in a family. The list does not include
// the people in `left`.
export function familyChoices(
  selectedId: number,
  ix: FamilyIndices,
  left: Set<number>
) {
  const self = ix.persons.get(selectedId);
  const family = householdsOf(selectedId, ix).flat();
  const choices: PersonChoice[] = [];
  const seen = new Set(left);
  function add(p: PersonRow, relation: string | null) {
    if (seen.has(p.id)) return;
    seen.add(p.id);
    choices.push(choiceOf(p, relation));
  }
  if (self !== undefined) add(self, null);
  for (const r of family) add(r.person, r.relation);
  return choices;
}

// Everyone that the search can find for a pick: all except `left`.
export function searchable(persons: Map<number, PersonRow>, left: Set<number>) {
  return new Map([...persons].filter(([id]) => !left.has(id)));
}
