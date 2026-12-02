// An operation, defined one time for the client and the server. Its name is its
// route: POST /d/<slug>/api/<name> on a dataset, or POST /api/<name> for all
// datasets (app.ts). `read` reads the request. The type of the answer goes with
// the operation. The HTTP adapters of the client (client/dataset-api) ask with
// it. The server (server/operations.ts) answers with it. Every request is a
// JSON object. An operation with no input sends `{}`.

// Reads the body of a request into the input. Any other value gives null, and
// the server then answers 400 with `expects`.
type Reader<In> = (body: Record<string, unknown>) => In | null;

// The form of the answer. 'json' is one JSON value, or 204 for no value.
// 'lines' is NDJSON, with one Out on each line, sent when it is ready.
export type AnswerKind = 'json' | 'lines';

export interface Operation<In, Out, Kind extends AnswerKind = AnswerKind> {
  answer: Kind;
  // The action of the operation, in the words of the person. A refusal without
  // its own words says that this action failed.
  doing: string;
  // The expected body. It tells the reader of a refusal the correct form.
  expects: string;
  read: Reader<In>;
  // Only the type of the answer, or of each line for 'lines'.
  out?: Out;
}

// An operation that answers one JSON value, or no value for `void`.
export function answers<In, Out>(
  doing: string,
  expects: string,
  read: Reader<In>
): Operation<In, Out, 'json'> {
  return { answer: 'json', doing, expects, read };
}

// An operation that answers one line at a time, when each line is ready.
export function streams<In, Line>(
  doing: string,
  expects: string,
  read: Reader<In>
): Operation<In, Line, 'lines'> {
  return { answer: 'lines', doing, expects, read };
}

// An operation with no input.
export function asksNothing<Out>(
  doing: string
): Operation<Nothing, Out, 'json'> {
  return answers(doing, '{}', () => ({}));
}

export type Nothing = Record<string, never>;

// Any operation, as the tables hold them.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- only read through InputOf and OutputOf
export type AnyOperation = Operation<any, any>;

export type InputOf<O> = O extends { read: (body: never) => infer In }
  ? Exclude<In, null>
  : never;
export type OutputOf<O> = O extends { out?: infer Out } ? Out : never;
