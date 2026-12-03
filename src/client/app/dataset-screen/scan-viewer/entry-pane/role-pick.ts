import {
  choiceOf,
  familyChoices
} from '@/client/shared/components/person-pick/choices';
import type { FamilyIndices, RoleChoice } from '@/client/shared/state';

// The person pick for a Role, from the choices of the state. With no people
// from the tree, it offers the family of the Selected person and the search.
// The people in `left` are not included.
export function pickFor(
  role: RoleChoice,
  ix: FamilyIndices,
  selected: number | null,
  left: Set<number>
) {
  const { people, newOne } = role;
  if (people !== null) {
    return {
      choices: people.flatMap((id) => {
        const p = ix.persons.get(id);
        return p === undefined ? [] : [choiceOf(p, null)];
      }),
      newOne,
      search: false
    };
  }
  return {
    choices: selected === null ? [] : familyChoices(selected, ix, left),
    newOne,
    search: true
  };
}
