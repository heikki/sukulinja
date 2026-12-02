// One request of the assistant to the dataset, described one time. It has the
// description and input for Claude, the label for the user, and the action.
// There are three kinds:
//
// - A read operation answers immediately.
// - A write operation only proposes a dataset operation of the app. That
//   operation runs when the user applies it (ADR-0025).
// - A show operation changes the view of the user, and changes no data.
//
// The tools for Claude come from these (catalogue.ts).

import type { OperationName } from '@/common/operations';
import type { ProposalItem, ShowOn } from '@/common/types';

import type { TreeView } from '../tree-view';

// A JSON schema for the input of an operation: an object of named fields.
export interface InputSchema {
  type: 'object';
  properties: Record<string, unknown>;
  required: string[];
  additionalProperties: false;
  [key: string]: unknown;
}

export interface ReadOperation<Input = Record<string, unknown>> {
  name: string;
  // For Claude: its answer, and when to use it.
  description: string;
  input: InputSchema;
  // For the user: its action, while it runs.
  label: (view: TreeView, input: Input) => string;
  // Its answer, as JSON for Claude.
  run: (view: TreeView, input: Input) => unknown;
  // False makes its tool not strict, as for a write.
  strict?: false;
}

// The proposal of a write operation: a dataset operation of the app by name,
// with its request body as a form sends it. It also has its effect in words for
// the user. The steps in `then` run after it, each on its answer. An example is
// a source that supports the new Fact.
export interface Asked {
  operation: OperationName;
  body: Record<string, unknown>;
  label: string;
  then?: LaterStep[];
  // True when it adds a person and answers their id, so a later item can be on
  // that person.
  addsPerson?: boolean;
  // The `personId` of the body is the person that this earlier item of the
  // Proposal adds. The app puts it in during the apply.
  onItem?: number;
  // The new dataset, which the user can open after the apply.
  opens?: ProposalItem['opens'];
}

export interface LaterStep {
  operation: OperationName;
  bodyAfter: (answer: unknown) => Record<string, unknown>;
}

export interface WriteOperation<Input = Record<string, unknown>> {
  name: string;
  // For Claude: its change, and when to use it.
  description: string;
  // Its own fields. The catalogue adds the `reason` of every write to them.
  input: InputSchema;
  // The proposed operation of the app, or the reason for a refusal. A person is
  // left out, or the named data does not exist.
  asks: (view: TreeView, input: Input) => Asked | { rejected: string };
  // The label of its batch, for `count` changes in one item. An operation
  // without it has no batch tool.
  many?: (count: number) => string;
  // False makes its tool not strict. A large input schema makes a grammar
  // that the API refuses as too large. The input is then checked against
  // the schema when it is run (fits.ts).
  strict?: false;
}

// Operations over any input, as the catalogue keeps them. The typecheck checks
// the input type of each operation where it is written.
export type AnyReadOperation = ReadOperation<never>;
export type AnyWriteOperation = WriteOperation<never>;

export function readOperation<Input>(op: ReadOperation<Input>) {
  return op as unknown as AnyReadOperation;
}

export function writeOperation<Input>(op: WriteOperation<Input>) {
  return op as unknown as AnyWriteOperation;
}

// The new view of a show operation, and its words under the answer.
export interface Shown {
  on: ShowOn;
  label: string;
}

export interface ShowOperation<Input = Record<string, unknown>> {
  name: string;
  // For Claude: its view, and when to use it.
  description: string;
  input: InputSchema;
  // The new view, or the reason for a refusal. The named data does not exist,
  // or it is a person that is left out.
  shows: (view: TreeView, input: Input) => Shown | { rejected: string };
}

export type AnyShowOperation = ShowOperation<never>;

export function showOperation<Input>(op: ShowOperation<Input>) {
  return op as unknown as AnyShowOperation;
}
