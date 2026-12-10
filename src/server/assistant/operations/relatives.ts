// This write proposes a new person as a relative of a person, with their own
// Facts. It asks for the same data as the form of the app. The other person is
// a person here, or the person that an earlier item of the Proposal adds. So
// Claude can propose a line of new people at once.

import { nameOf } from '@/server/assistant/tree-view';
import type { TreeView } from '@/server/assistant/tree-view';
import { ADDABLE_FACTS, onceOnly } from '@/shared/facts';
import { OPERATIONS } from '@/shared/operations';
import type { FactFields, Relation, Sex } from '@/shared/types';

import type { Asked, LaterStep } from './operation';
import { writeOperation } from './operation';

const RELATIONS: Relation[] = [
  'father',
  'mother',
  'spouse',
  'sibling',
  'child'
];
const SEXES: Sex[] = ['M', 'F', 'X', 'U'];
const PERSON_FACTS = ADDABLE_FACTS.filter((k) => !k.family).map((k) => k.tag);

interface NewFact extends FactFields {
  tag: string;
}

interface AddRelative {
  personId: number | null;
  personOfItem: number | null;
  relation: Relation;
  familyId: number | null;
  given: string;
  surname: string;
  sex: Sex;
  facts: NewFact[];
}

// When there is no such person, the result is the reason.
function anchorOf(
  view: TreeView,
  { personId, personOfItem, familyId }: AddRelative
): { words: string } | { rejected: string } {
  if ((personId === null) === (personOfItem === null)) {
    return { rejected: 'Give personId or personOfItem, not both.' };
  }
  if (personId !== null) {
    const why = view.unwritable(personId);
    return why === null ? { words: view.nameOf(personId) } : { rejected: why };
  }
  if (familyId !== null) {
    return { rejected: 'familyId must be null with personOfItem.' };
  }
  return { words: `the person of item #${personOfItem}` };
}

// The addFact of the app can refuse a fact. Or two facts can be births.
function refusedFacts(facts: NewFact[]) {
  const seen = new Set<string>();
  for (const fact of facts) {
    const body = { personId: 1, fact: { ...fact, familyId: null } };
    if (OPERATIONS.addFact.read(body) === null) {
      return `The fact ${fact.tag} isn't one the app can add.`;
    }
    if (onceOnly(fact.tag) && seen.has(fact.tag)) {
      return `Only one ${fact.tag} can be added.`;
    }
    seen.add(fact.tag);
  }
  return null;
}

// Each step adds one fact to the new person. The addRelative operation answers
// the id of that person.
function factSteps(facts: NewFact[]): LaterStep[] {
  return facts.map((fact) => ({
    operation: 'addFact',
    bodyAfter: (personId) => ({ personId, fact: { ...fact, familyId: null } })
  }));
}

export const addRelative = writeOperation<AddRelative>({
  name: 'add_relative',
  description:
    "Proposes a new person added to the tree as the father, mother, spouse, sibling or child of someone, as the app's form adds one, with their own facts added after (not a marriage's). The someone is a person here (`personId`), or the person an earlier item of this Proposal adds (`personOfItem`, its item number); give one and leave the other null. That item must be applied first. A parent goes into the someone's parents' family, a sibling too, and a spouse starts a new family with them, or takes the free parent place of `familyId` (a family where the someone is the only parent), so its children become the spouse's too. A child goes into the someone's one family, or into `familyId` (a family they're a spouse in, by `person`) when they have several; `familyId` is null otherwise. Facts as add_fact takes them; leave a field empty for none. Use it to bring a few people from another dataset that this tree lacks, after checking they aren't here already; to bring all of another dataset's changes, use sync_from_dataset.",
  input: {
    type: 'object',
    properties: {
      personId: { type: ['integer', 'null'] },
      personOfItem: { type: ['integer', 'null'] },
      relation: { type: 'string', enum: RELATIONS },
      familyId: { type: ['integer', 'null'] },
      given: { type: 'string' },
      surname: { type: 'string' },
      sex: { type: 'string', enum: SEXES },
      facts: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            tag: { type: 'string', enum: PERSON_FACTS },
            date: { type: 'string' },
            place: { type: 'string' },
            address: { type: 'string' },
            value: { type: 'string' },
            type: { type: 'string' }
          },
          required: ['tag', 'date', 'place', 'address', 'value', 'type'],
          additionalProperties: false
        }
      }
    },
    required: [
      'personId',
      'personOfItem',
      'relation',
      'familyId',
      'given',
      'surname',
      'sex',
      'facts'
    ],
    additionalProperties: false
  },
  // Its nested facts make a grammar too large for a strict tool.
  strict: false,
  asks(view, input) {
    const anchor = anchorOf(view, input);
    if ('rejected' in anchor) return anchor;
    const refused = refusedFacts(input.facts);
    if (refused !== null) return { rejected: refused };
    const { personId, personOfItem, relation, familyId, facts } = input;
    const who = { given: input.given, surname: input.surname, sex: input.sex };
    const name = nameOf(who);
    const n = facts.length;
    const also = n === 0 ? '' : ` and ${n} ${n === 1 ? 'fact' : 'facts'}`;
    // A spouse in a family of the person becomes a parent of its children.
    const parentToo =
      relation === 'spouse' && familyId !== null
        ? ', as a parent of their children'
        : '';
    const asked: Asked = {
      operation: 'addRelative',
      body: { personId, relative: { relation, who, familyId } },
      label: `Add ${name} as the ${relation} of ${anchor.words}${parentToo}${also}`,
      addsPerson: true,
      then: factSteps(facts)
    };
    return personOfItem === null ? asked : { ...asked, onItem: personOfItem };
  }
});
