// Its name is its route: POST /d/<slug>/api/<name> on a dataset, or POST
// /api/<name> for all datasets (app.ts). `read` reads the request. The type of
// the answer goes with the operation. The HTTP adapters of the client
// (client/dataset-api) ask with it. The server (server/operations.ts) answers
// with it. Every request is a JSON object. An operation with no input sends
// `{}`.

// Any other value gives null, and the server then answers 400 with `expects`.
type Reader<In> = (body: Record<string, unknown>) => In | null;

export type AnswerKind = 'json' | 'lines';

export interface Operation<In, Out, Kind extends AnswerKind = AnswerKind> {
  answer: Kind;
  // A refusal without its own words says that this action failed.
  doing: string;
  // It tells the reader of a refusal the correct form.
  expects: string;
  read: Reader<In>;
  // Only the type of the answer, or of each line for 'lines'.
  out?: Out;
}

export function answers<In, Out>(
  doing: string,
  expects: string,
  read: Reader<In>
): Operation<In, Out, 'json'> {
  return { answer: 'json', doing, expects, read };
}

export function streams<In, Line>(
  doing: string,
  expects: string,
  read: Reader<In>
): Operation<In, Line, 'lines'> {
  return { answer: 'lines', doing, expects, read };
}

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
