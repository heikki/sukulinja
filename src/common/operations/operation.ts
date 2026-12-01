// An operation, defined once for both sides of the seam: its name is its
// route (POST /d/<slug>/api/<name> for a dataset's, POST /api/<name> for
// one shared by them all, app.ts), `read` takes its request apart, and
// its answer's type rides along. The client's HTTP adapters
// (client/dataset-api) ask by it; the server (server/operations.ts)
// answers by it. Every request is a JSON object; one taking nothing sends
// `{}`.

// What a request's body must be: its input, or null for anything else,
// which the server answers 400 with `expects`.
type Reader<In> = (body: Record<string, unknown>) => In | null;

// Answered as one JSON value ('json'; none answers 204), or as NDJSON,
// one Out a line, as it's found ('lines').
export type AnswerKind = 'json' | 'lines';

export interface Operation<In, Out, Kind extends AnswerKind = AnswerKind> {
  answer: Kind;
  // What the operation does, in the person's words. A refusal that has no
  // words of its own says that this failed.
  doing: string;
  // The body expected, for the person reading why a request was refused.
  expects: string;
  read: Reader<In>;
  // Only the type: what it answers (each line, for 'lines').
  out?: Out;
}

// Answers one JSON value, or none for `void`.
export function answers<In, Out>(
  doing: string,
  expects: string,
  read: Reader<In>
): Operation<In, Out, 'json'> {
  return { answer: 'json', doing, expects, read };
}

// Answers a line at a time, as it's found.
export function streams<In, Line>(
  doing: string,
  expects: string,
  read: Reader<In>
): Operation<In, Line, 'lines'> {
  return { answer: 'lines', doing, expects, read };
}

// One taking nothing.
export function asksNothing<Out>(
  doing: string
): Operation<Nothing, Out, 'json'> {
  return answers(doing, '{}', () => ({}));
}

export type Nothing = Record<string, never>;

// Any operation, as tables hold them.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- only read through InputOf and OutputOf
export type AnyOperation = Operation<any, any>;

export type InputOf<O> = O extends { read: (body: never) => infer In }
  ? Exclude<In, null>
  : never;
export type OutputOf<O> = O extends { out?: infer Out } ? Out : never;
