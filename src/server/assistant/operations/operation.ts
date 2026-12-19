/* eslint-disable @typescript-eslint/no-unsafe-type-assertion -- the functions at the end give the erased types, see AnyReadOperation */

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

import type { TreeView } from '@/server/assistant/tree-view';
import type { OperationName } from '@/shared/operations';
import type { ProposalItem, ShowOn } from '@/shared/types';

export interface InputSchema {
  type: 'object';
  properties: Record<string, unknown>;
  required: string[];
  additionalProperties: false;
  [key: string]: unknown;
}

interface ReadOperation<Input = Record<string, unknown>> {
  name: string;
  // For Claude: its answer, and when to use it.
  description: string;
  input: InputSchema;
  // For the user: its action, while it runs.
  label: (view: TreeView, input: Input) => string;
  run: (view: TreeView, input: Input) => unknown;
  strict?: false;
}

// It also has its effect in words for the user. The steps in `then` run after
// it, each on its answer. An example is a source that supports the new Fact.
export interface Asked {
  operation: OperationName;
  body: Record<string, unknown>;
  label: string;
  // The parts of the change, one on each line under the label.
  lines?: string[];
  // True when the change changes nothing in the tree.
  changesNothing?: true;
  then?: LaterStep[];
  // True when it adds a person and answers their id, so a later item can be on
  // that person.
  addsPerson?: boolean;
  // The `personId` of the body is the person that this earlier item of the
  // Proposal adds. The app puts it in during the apply.
  onItem?: number;
  opens?: ProposalItem['opens'];
}

export interface LaterStep {
  operation: OperationName;
  bodyAfter: (answer: unknown) => Record<string, unknown>;
}

interface WriteOperation<Input = Record<string, unknown>> {
  name: string;
  // For Claude: its change, and when to use it.
  description: string;
  // The catalogue adds the `reason` of a write to them (writeInput).
  input: InputSchema;
  // A person is left out, or the named data does not exist.
  asks: (view: TreeView, input: Input) => Asked | { rejected: string };
  // An operation without it has no batch tool.
  many?: (count: number) => string;
  // False when the label of the item already tells why. Its tool then takes
  // no reason, and the item shows none.
  reason?: false;
  // A large input schema makes a grammar that the API refuses as too large. The
  // input is then checked against the schema when it is run (fits.ts).
  strict?: false;
}

// The typecheck checks the input type of each operation where it is written.
// An operation in a list takes any input. The API checks the input of Claude
// against the schema of the tool before the call, or fits.ts checks it. So the
// input has the type that the operation gives.
export type AnyReadOperation = ReadOperation<unknown>;
export type AnyWriteOperation = WriteOperation<unknown>;

export function readOperation<Input>(op: ReadOperation<Input>) {
  return op as unknown as AnyReadOperation;
}

export function writeOperation<Input>(op: WriteOperation<Input>) {
  return op as unknown as AnyWriteOperation;
}

interface Shown {
  on: ShowOn;
  label: string;
}

interface ShowOperation<Input = Record<string, unknown>> {
  name: string;
  // For Claude: its view, and when to use it.
  description: string;
  input: InputSchema;
  // The named data does not exist, or it is a person that is left out.
  shows: (view: TreeView, input: Input) => Shown | { rejected: string };
}

export type AnyShowOperation = ShowOperation<unknown>;

export function showOperation<Input>(op: ShowOperation<Input>) {
  return op as unknown as AnyShowOperation;
}
