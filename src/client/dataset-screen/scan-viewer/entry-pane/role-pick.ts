import {
  choiceOf,
  familyChoices
} from '@/client/common/components/person-pick/choices';
import type { FamilyIndices, RoleChoice } from '@/client/common/state';

// The person pick for a Role, from the choices of the state. With no people
// from the tree, it offers the family of the Selected person and the search.
// The people in `left` are not included.
//
// A Role that makes no new person with the Entry gets `relativesOf`. Then the
// pick offers "New father…" and the other relations of the Selected person.
// Their form puts the person in the tree at once, as in the Photo viewer.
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
      relativesOf: null,
      search: false
    };
  }
  return {
    choices: selected === null ? [] : familyChoices(selected, ix, left),
    newOne,
    relativesOf: newOne === null ? selected : null,
    search: true
  };
}
