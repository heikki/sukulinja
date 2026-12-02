// Proposing a new person added as someone's relative, with their own
// Facts, as the app's form adds one. The someone is a person here, or the
// person an earlier item of the Proposal adds, so a line of new people is
// proposed at once.

import { ADDABLE_FACTS, onceOnly } from '@/common/facts';
import { OPERATIONS } from '@/common/operations';
import type { FactFields, Relation, Sex } from '@/common/types';

import { nameOf } from '../tree-view';
import type { TreeView } from '../tree-view';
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

// Who the new person is a relative of, in words, or why there's no one.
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

// Why the facts can't be added to a new person: one the app's addFact
// wouldn't read, or two births, deaths and the like. Null when they can.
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

// Each fact added to the person added, whose id the step before answers.
function factSteps(facts: NewFact[]): LaterStep[] {
  return facts.map((fact) => ({
    operation: 'addFact',
    bodyAfter: (personId) => ({ personId, fact: { ...fact, familyId: null } })
  }));
}

export const addRelative = writeOperation<AddRelative>({
  name: 'add_relative',
  description:
    "Proposes a new person added to the tree as the father, mother, spouse, sibling or child of someone, as the app's form adds one, with their own facts added after (not a marriage's). The someone is a person here (`personId`), or the person an earlier item of this Proposal adds (`personOfItem`, its item number); give one and leave the other null. That item must be applied first. A parent goes into the someone's parents' family, a sibling too, and a spouse starts a new family with them. A child goes into the someone's one family, or into `familyId` (a family they're a spouse in, by `person`) when they have several; `familyId` is null otherwise. Facts as add_fact takes them; leave a field empty for none. Use it to bring people from another dataset that this tree lacks, after checking they aren't here already.",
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
    const asked: Asked = {
      operation: 'addRelative',
      body: { personId, relative: { relation, who, familyId } },
      label: `Add ${name} as the ${relation} of ${anchor.words}${also}`,
      addsPerson: true,
      then: factSteps(facts)
    };
    return personOfItem === null ? asked : { ...asked, onItem: personOfItem };
  }
});
