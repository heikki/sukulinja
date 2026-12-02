// Calls to the app over HTTP, which all adapters share. A request gives its
// answer, or its refusal as an ApiError. An operation table gives its calls
// (common/operations).

import { readNdjson } from '@/client/ndjson';
import type {
  AnyOperation,
  InputOf,
  Nothing,
  OutputOf
} from '@/common/operations';

// A request that the app answered with an error, or a request that could not
// reach the app. Its words are for the user. Any other error is a bug.
export class ApiError extends Error {
  override name = 'ApiError';
}

export const NOT_RESPONDING = 'The app is not responding.';

export interface FetchOptions {
  // The function that sends a request. By default, it is the global fetch.
  fetch?: (req: Request) => Promise<Response>;
  // The prefix of every URL. The app has none, because its pages share its
  // origin.
  origin?: string;
}

type Send = (req: Request) => Promise<Response>;

// After `signal` aborts, a call rejects with the reason of the signal. This
// occurs for any failure, and also when the answer came. So a caller can tell a
// superseded call from a failed call. This function also checks the signal,
// because a test `fetch` can ignore the signal.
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

// Sends a request and gives the answer, when it is not an error. `what` names
// the request when the app gives no words.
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

// The result of an operation call: the answer, or the lines of the answer when
// they come.
type Asked<O> = O extends { answer: 'lines' }
  ? AsyncGenerator<OutputOf<O>, void, undefined>
  : Promise<OutputOf<O>>;

// One method for each operation of the table, by its name. The method takes the
// input of the operation and an abort signal. An operation with no input takes
// only the signal. Each call rejects with ApiError when it fails, and with the
// reason of the signal after the signal aborts.
export type ClientOf<T extends Table> = {
  [N in keyof T]: [InputOf<T[N]>] extends [Nothing]
    ? (signal?: AbortSignal) => Asked<T[N]>
    : (input: InputOf<T[N]>, signal?: AbortSignal) => Asked<T[N]>;
};

// Calls the operations of the table at `base`. Each call is a POST to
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
      // A line that is not JSON is a bug. A cut stream is not a bug.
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

// True when a call has only a signal, or nothing. An operation with no input
// gets such a call.
function takesNothing(args: unknown[]) {
  return args[0] === undefined || args[0] instanceof AbortSignal;
}
