// Asking the app over HTTP, shared by its adapters: a request's answer or
// its refusal as an ApiError, and an operation table's calls
// (common/operations).

import { readNdjson } from '@/client/ndjson';
import type {
  AnyOperation,
  InputOf,
  Nothing,
  OutputOf
} from '@/common/operations';

// A request the app answered with an error, or couldn't be reached for. Its
// words are for the person using the app. Anything else thrown is a bug.
export class ApiError extends Error {
  override name = 'ApiError';
}

export const NOT_RESPONDING = 'The app is not responding.';

export interface FetchOptions {
  // How a request is sent; the global fetch by default.
  fetch?: (req: Request) => Promise<Response>;
  // Prefixed to every URL; none in the app, whose pages share its origin.
  origin?: string;
}

type Send = (req: Request) => Promise<Response>;

// After `signal` aborts, a call rejects with the signal's reason, whatever
// it failed with and even if its answer came, so a caller can tell
// superseded from failed. Checked here as well as by `fetch`, since a
// `fetch` given in tests may not watch the signal.
export async function settled<T>(
  signal: AbortSignal | undefined,
  run: () => T
) {
  try {
    const value = await run();
    signal?.throwIfAborted();
    return value;
  } catch (err) {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- the abort's own reason
    if (signal?.aborted === true) throw signal.reason;
    throw err;
  }
}

// Sends a request: the answer, if it's not an error. `what` names the
// request when the app gives no words of its own.
export function asker(send: Send) {
  return async function ask(what: string, url: string, init: RequestInit = {}) {
    const req = new Request(url, init);
    const res = await send(req).catch((err: unknown) => {
      throw new ApiError(NOT_RESPONDING, { cause: err });
    });
    if (res.ok) return res;
    const words = await res.text().catch(() => '');
    throw new ApiError(words === '' ? `${what} failed (${res.status})` : words);
  };
}

type Table = Record<string, AnyOperation>;

// What asking an operation gives. It is the answer, or the lines of the
// answer as they come.
type Asked<O> = O extends { answer: 'lines' }
  ? AsyncGenerator<OutputOf<O>, void, undefined>
  : Promise<OutputOf<O>>;

// One method for each of the table's operations, by its name. The method
// takes the operation's input and an abort signal. An operation that takes
// nothing takes only the signal. Each call rejects with ApiError when it
// fails, and with the signal's reason once the signal aborts.
export type ClientOf<T extends Table> = {
  [N in keyof T]: [InputOf<T[N]>] extends [Nothing]
    ? (signal?: AbortSignal) => Asked<T[N]>
    : (input: InputOf<T[N]>, signal?: AbortSignal) => Asked<T[N]>;
};

// Asks the table's operations at `base`. Each one is posted to
// <base>/<name>.
export function clientOf<T extends Table>(
  table: T,
  send: Send,
  base: string
): ClientOf<T> {
  const ask = asker(send);

  async function post(
    name: string,
    op: AnyOperation,
    input: unknown,
    signal?: AbortSignal
  ) {
    return await ask(op.doing, `${base}/${name}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
      signal
    });
  }

  async function call(
    name: string,
    op: AnyOperation,
    input: unknown,
    signal?: AbortSignal
  ) {
    return await settled(signal, async () => {
      const res = await post(name, op, input, signal);
      if (res.status === 204) return undefined;
      return (await res.json()) as unknown;
    });
  }

  async function* lines(
    name: string,
    op: AnyOperation,
    input: unknown,
    signal?: AbortSignal
  ): AsyncGenerator<unknown, void, undefined> {
    const res = await settled(
      signal,
      async () => await post(name, op, input, signal)
    );
    if (res.body === null) throw new ApiError(NOT_RESPONDING);
    try {
      for await (const line of readNdjson(res.body)) {
        signal?.throwIfAborted();
        yield line;
      }
    } catch (err) {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- the abort's own reason
      if (signal?.aborted === true) throw signal.reason;
      // A line that isn't JSON is a bug. A stream that is cut off isn't.
      if (err instanceof SyntaxError) throw err;
      throw new ApiError(NOT_RESPONDING, { cause: err });
    }
  }

  const client: Record<string, unknown> = {};
  for (const [name, op] of Object.entries(table)) {
    client[name] = (...args: unknown[]) => {
      const [input, signal] = takesNothing(args) ? [{}, args[0]] : args;
      const at = signal as AbortSignal | undefined;
      return op.answer === 'lines'
        ? lines(name, op, input, at)
        : call(name, op, input, at);
    };
  }
  return client as ClientOf<T>;
}

// Whether a call was made with only a signal, or with nothing. That is how
// an operation that takes nothing is called.
function takesNothing(args: unknown[]) {
  return args[0] === undefined || args[0] instanceof AbortSignal;
}
