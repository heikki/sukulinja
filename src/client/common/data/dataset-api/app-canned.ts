/* eslint-disable @typescript-eslint/no-unsafe-type-assertion -- a Proxy answers each call by its name, so the types of all the calls meet here */

// An AppApi for tests. Each call answers with the value that the test gave for
// its name. A call with no value answers undefined. It keeps no rules. It
// records each call by name and input, so a test can see the calls.

import type { AppApi } from './app';
import type { Call } from './memory';

interface CannedAppApi extends AppApi {
  calls: Call[];
}

export function cannedAppApi(answers: Partial<AppApi> = {}): CannedAppApi {
  const calls: Call[] = [];
  const given = answers as Record<
    string,
    ((...args: unknown[]) => Promise<unknown>) | undefined
  >;
  const target: Partial<CannedAppApi> = {};
  return new Proxy(target as CannedAppApi, {
    get(_, name): unknown {
      if (name === 'calls') return calls;
      // The object is not a promise, so `then` is not one of its calls.
      if (typeof name !== 'string' || name === 'then') return undefined;
      return async (...args: unknown[]) => {
        const input = args[0] instanceof AbortSignal ? undefined : args[0];
        calls.push({ name, input });
        return await (given[name]?.(...args) ?? Promise.resolve(undefined));
      };
    }
  });
}
