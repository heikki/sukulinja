// Answers a table of operations (shared/operations). A request is POST
// <base>/api/<name> with the JSON body of the operation. The base of a dataset
// is /d/<slug>. The operations that all datasets share are at the root. This
// module reads the body with the `read` of the operation. So a handler gets its
// input only in the form that the operation defines. The handler answers with
// its output or throws a Refusal.

import type { AnyOperation, InputOf, OutputOf } from '@/shared/operations';
import { fieldsOf } from '@/shared/operations/read';

// The status is 400 for a request that the rules refuse, and 404 for missing
// data. It is 409 for a conflict, 500 for a system failure, and 502 for an
// Astia failure.
export class Refusal extends Error {
  override name = 'Refusal';
  constructor(
    readonly status: 400 | 404 | 409 | 500 | 502,
    words: string
  ) {
    super(words);
  }
}

export function notFound(what: string) {
  return new Refusal(404, `${what} not found`);
}

// A refusal by the rules of a module, in the words of the app.
export function rejected(words: string) {
  return { rejected: words };
}

// The answer of a module is its value, `{ rejected }` for a refusal by its
// rules, or null for missing data.
export function answered<T>(
  result: T | { rejected: string } | null,
  missing: string
): T {
  if (result === null) throw notFound(missing);
  if (typeof result === 'object' && 'rejected' in result) {
    throw new Refusal(400, result.rejected);
  }
  return result;
}

// It can refuse before the first line.
type Answer<O> = O extends { answer: 'lines' }
  ? AsyncIterable<OutputOf<O>> | Promise<AsyncIterable<OutputOf<O>>>
  : OutputOf<O> | Promise<OutputOf<O>>;

// `signal` aborts when its client leaves.
export type Handler<O> = (input: InputOf<O>, signal: AbortSignal) => Answer<O>;

export type Handlers<Table> = { [K in keyof Table]: Handler<Table[K]> };

// A handler that takes any input. The `read` of the operation checks the input
// before the call, so the input has the form of the operation.
type AnyHandler = (input: unknown, signal: AbortSignal) => unknown;

// The handler of the operation with the name. The caller checks that the name
// is in the handlers.
export function handlerOf(handlers: object, name: string) {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- see AnyHandler
  return Reflect.get(handlers, name) as AnyHandler;
}

function isLines(value: unknown): value is AsyncIterable<unknown> {
  return (
    typeof value === 'object' && value !== null && Symbol.asyncIterator in value
  );
}

const ROUTE_RE = /^\/api\/(?<name>[A-Za-z]+)$/u;

type Table = Record<string, AnyOperation>;

async function bodyOf(req: Request) {
  const body: unknown = await req.json().catch(() => null);
  return fieldsOf(body);
}

function refused(err: unknown) {
  if (!(err instanceof Refusal)) throw err;
  return new Response(err.message, { status: err.status });
}

// A cancel of the stream lets the current value finish, and no one reads it.
function linesOf(lines: AsyncIterable<unknown>) {
  const it = lines[Symbol.asyncIterator]();
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await it.next();
      if (next.done === true) controller.close();
      else controller.enqueue(enc.encode(`${JSON.stringify(next.value)}\n`));
    },
    async cancel() {
      await it.return?.();
    }
  });
  return new Response(stream, {
    headers: { 'content-type': 'application/x-ndjson' }
  });
}

// The result is null for a body of the wrong form.
async function inputOf(op: AnyOperation, req: Request): Promise<unknown> {
  const body = await bodyOf(req);
  return body === null ? null : op.read(body);
}

async function answerOf(op: AnyOperation, out: unknown) {
  if (op.answer === 'lines') {
    const lines: unknown = await out;
    if (!isLines(lines)) throw new Error(`${op.expects} gave no lines`);
    return linesOf(lines);
  }
  const value: unknown = await out;
  return value === undefined
    ? new Response(null, { status: 204 })
    : Response.json(value);
}

// Answers the operation of the table that a request names, with its handler.
// The result is null for a path that names no operation. The type makes sure
// that every operation has a handler. `path` is the part of the request path
// after the base.
export function serveOperations<T extends Table>(
  table: T,
  handlers: Handlers<T>
) {
  return async (req: Request, path: string): Promise<Response | null> => {
    const name = ROUTE_RE.exec(path)?.groups?.name;
    if (name === undefined || !Object.hasOwn(table, name)) return null;
    if (req.method !== 'POST') {
      return new Response('method not allowed', { status: 405 });
    }
    const op = table[name]!;
    const input = await inputOf(op, req);
    if (input === null) {
      return new Response(`expected ${op.expects}`, { status: 400 });
    }
    const handler = handlerOf(handlers, name);
    try {
      return await answerOf(op, handler(input, req.signal));
    } catch (err) {
      return refused(err);
    }
  };
}
