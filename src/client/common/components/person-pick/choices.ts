import type { MenuItem } from '@/client/common/components/context-menu';
import { formatDates, formatName } from '@/client/common/data/person-labels';
import type { FamilyIndices } from '@/client/common/state';
import { householdsOf } from '@/client/common/state/people/households';
import type { PersonRow } from '@/shared/types';

// The menu names them with their relation and their years, muted next to the
// name.
export interface PersonChoice {
  personId: number;
  label: string;
  muted: MenuItem['muted'];
}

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

export function searchable(persons: Map<number, PersonRow>, left: Set<number>) {
  return new Map([...persons].filter(([id]) => !left.has(id)));
}
