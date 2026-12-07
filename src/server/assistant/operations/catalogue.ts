// To add an operation to the assistant, add one entry here.

import type Anthropic from '@anthropic-ai/sdk';

import { supportFact } from './citations';
import { copyToNewDataset } from './datasets';
import {
  missingPeople,
  otherDatasets,
  otherPerson,
  syncFromDataset
} from './elsewhere';
import { addFact, editFact } from './facts';
import { changes, remind, reminders } from './notes';
import type {
  AnyReadOperation,
  AnyShowOperation,
  AnyWriteOperation,
  InputSchema
} from './operation';
import { findPersons, movePerson, person, renamePerson } from './persons';
import { placeFacts, places } from './places';
import { addRelative } from './relatives';
import { openSource, selectPerson } from './show';

export const READ_OPERATIONS: readonly AnyReadOperation[] = [
  findPersons,
  person,
  places,
  placeFacts,
  reminders,
  changes,
  otherDatasets,
  missingPeople,
  otherPerson
];

export const WRITE_OPERATIONS: readonly AnyWriteOperation[] = [
  addFact,
  editFact,
  supportFact,
  renamePerson,
  movePerson,
  addRelative,
  remind,
  copyToNewDataset,
  syncFromDataset
];

export const SHOW_OPERATIONS: readonly AnyShowOperation[] = [
  selectPerson,
  openSource
];

// It belongs to the conversation, not to the app.
export const WITHDRAW = 'withdraw_proposal_item';

const MANY = '_many';

export function batchOf(name: string) {
  if (!name.endsWith(MANY)) return null;
  const op = writeNamed(name.slice(0, -MANY.length));
  return op?.many === undefined ? null : op;
}

// The API refuses more strict tools than this, because their grammar becomes
// too large (tested 2026-12-02). A new tool past this number is not strict.
export const MAX_STRICT = 16;

// The maximum number of changes in one batch. So the tool input of one answer
// stays at a size that Claude writes reliably.
export const MAX_BATCH = 200;

export function operationNamed(name: string) {
  return READ_OPERATIONS.find((op) => op.name === name) ?? null;
}

export function writeNamed(name: string) {
  return WRITE_OPERATIONS.find((op) => op.name === name) ?? null;
}

export function showNamed(name: string) {
  return SHOW_OPERATIONS.find((op) => op.name === name) ?? null;
}

export function withReason(input: InputSchema): InputSchema {
  return {
    ...input,
    properties: {
      ...input.properties,
      reason: {
        type: 'string',
        description:
          'Why, in a sentence for the user, in their language: what in the tree or its sources says so.'
      }
    },
    required: [...input.required, 'reason']
  };
}

// The input schema of the tool of a write. It adds the reason, unless the
// item of the write tells its own reason.
export function writeInput(op: AnyWriteOperation): InputSchema {
  return op.reason === false ? op.input : withReason(op.input);
}

// The batch tool of a write: many of its inputs, and one reason for all of
// them. It is not strict, because an array of the whole input of a write makes
// a grammar that the API refuses as too large. So the app checks its input when
// it runs (fits.ts).
function batchTool(op: AnyWriteOperation): Anthropic.Beta.BetaTool {
  return {
    name: `${op.name}${MANY}`,
    input_schema: batchSchema(op),
    description: `Proposes many ${op.name} changes as one item of the Proposal, for changes across many people (at most ${MAX_BATCH}): the user sees how many and a few of them, and applies them at once. Each one is checked as ${op.name} checks it; those that can't be proposed are left out and told.`
  };
}

export function batchSchema(op: AnyWriteOperation) {
  return withReason({
    type: 'object',
    properties: {
      changes: { type: 'array', items: op.input }
    },
    required: ['changes'],
    additionalProperties: false
  });
}

const WITHDRAW_TOOL: Anthropic.Beta.BetaTool = {
  name: WITHDRAW,
  description:
    'Takes an item you proposed back out of the Proposal, by its number, when the user asks or it turns out wrong. One already applied stays done.',
  input_schema: {
    type: 'object',
    properties: { item: { type: 'integer' } },
    required: ['item'],
    additionalProperties: false
  },
  strict: true
};

// The tools in a fixed order, so the prefix of the request stays cacheable. The
// order is: the reads, the shows, the writes and their batch tools, then the
// withdraw tool.
export function toolsOf(
  reads: readonly AnyReadOperation[],
  writes: readonly AnyWriteOperation[] = [],
  shows: readonly AnyShowOperation[] = []
): Anthropic.Beta.BetaTool[] {
  return [
    ...reads.map((op) => ({
      name: op.name,
      description: op.description,
      input_schema: op.input,
      ...(op.strict === false ? {} : { strict: true as const })
    })),
    ...shows.map((op) => ({
      name: op.name,
      description: op.description,
      input_schema: op.input,
      strict: true as const
    })),
    ...writes.map((op) => ({
      name: op.name,
      description: op.description,
      input_schema: writeInput(op),
      ...(op.strict === false ? {} : { strict: true as const })
    })),
    ...writes.filter((op) => op.many !== undefined).map(batchTool),
    ...(writes.length === 0 ? [] : [WITHDRAW_TOOL])
  ];
}
